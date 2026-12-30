import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Zap,
  Wifi,
  Droplets,
  Vibrate,
  ShieldAlert,
  ShieldCheck,
  Flame,
  Play,
  Square,
  RefreshCw,
  MapPin,
  Bluetooth,
  Radio,
  SmartphoneNfc,
  Signal,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HardDrive,
  Fingerprint,
} from 'lucide-react';
import { TestResult } from '../types';
import { MemoryStorageTest } from './tests/MemoryStorageTest';
import { FingerprintTesterPanel } from './FingerprintTesterPanel';
import {
  ChargerTelemetry,
  NetworkLabSnapshot,
  SecurityCheckResult,
  VibrateMode,
  nativeVibratePattern,
  readChargerTelemetry,
  readNetworkLabSnapshot,
  readSecurityCheck,
} from '../utils/nativeBridge';

type LabSubTab = 'memory' | 'fingerprint' | 'charger' | 'network' | 'cleaner' | 'security' | 'cpu';

interface HardwareLabViewProps {
  memoryResult?: TestResult;
  onSaveMemory?: (result: Omit<TestResult, 'id' | 'updatedAt'>) => void;
}

interface WattSample {
  t: number;
  watts: number;
  ma: number;
}

interface CpuSample {
  sec: number;
  ops: number;
  tempC: number | null;
}

interface GpsFixState {
  status: 'idle' | 'searching' | 'locked' | 'error';
  lat?: number;
  lng?: number;
  accuracyM?: number;
  lockSec?: number;
  error?: string;
}

type CleanModeId = 'water' | 'dust' | 'pulse' | 'high';

const CLEAN_MODES: Array<{ id: CleanModeId; label: string; desc: string; freq: string }> = [
  { id: 'water', label: 'পানি বের করা', desc: 'গভীর ১৬৫ Hz সাইনে পোর্টের পানি ছিটকে বের করে', freq: '165 Hz' },
  { id: 'dust', label: 'ধুলা ঝাড়া', desc: '২২০–৪২০ Hz সুইপ তরঙ্গে সূক্ষ্ম ধুলা আলগা করে', freq: '220–420 Hz' },
  { id: 'pulse', label: 'ডীপ পালস', desc: 'ছন্দময় ১৪০ Hz ধাক্কায় আটকে থাকা ময়লা পরিষ্কার করে', freq: '140 Hz Pulse' },
  { id: 'high', label: 'হাই-বার্স্ট', desc: '৬৫০ Hz ক্লিনিং বার্স্টে স্পিকার জালি পরিষ্কার করে', freq: '650 Hz' },
];

const VIBRATE_PATTERNS: Array<{ mode: VibrateMode; label: string; hint: string }> = [
  { mode: 'short', label: 'শর্ট ট্যাপ', hint: '১১০ ms' },
  { mode: 'double', label: 'ডাবল পালস', hint: '২ বার' },
  { mode: 'heavy', label: 'হেভি র‍্যাম্প', hint: '৫৫০ ms' },
  { mode: 'pulse', label: 'রাইদম পালস', hint: '৪ বার' },
  { mode: 'sos', label: 'SOS সিগন্যাল', hint: 'প্যাটার্ন' },
];

function classifyCharger(watts: number | null, charging: boolean): { title: string; color: string } {
  if (!charging || watts === null) return { title: 'চার্জার সংযুক্ত নয় / পরিমাপ হয়নি', color: 'text-slate-400' };
  const w = Math.abs(watts);
  if (w >= 35) return { title: 'ফ্ল্যাগশিপ সুপার ফাস্ট চার্জ', color: 'text-emerald-300' };
  if (w >= 18) return { title: 'ফাস্ট চার্জ (PD / QC)', color: 'text-cyan-300' };
  if (w >= 9) return { title: 'সাধারণ AC চার্জ', color: 'text-amber-300' };
  return { title: 'ধীর চার্জ (USB / নরমাল কেবল / ৮০%+)', color: 'text-rose-300' };
}

function wifiSignalLabel(rssi: number): string {
  if (rssi <= -120) return '—';
  if (rssi >= -55) return 'দারুণ';
  if (rssi >= -67) return 'ভালো';
  if (rssi >= -78) return 'মাঝারি';
  return 'দুর্বল';
}

export function HardwareLabView({ memoryResult, onSaveMemory }: HardwareLabViewProps) {
  const [subTab, setSubTab] = useState<LabSubTab>('memory');

  // ---------- 1. CHARGER WATTAGE STATE ----------
  const [charger, setCharger] = useState<ChargerTelemetry | null>(null);
  const [wattHistory, setWattHistory] = useState<WattSample[]>([]);
  const [peakWatts, setPeakWatts] = useState<number>(0);

  useEffect(() => {
    if (subTab !== 'charger') return;
    let active = true;

    const sample = () => {
      if (!active) return;
      const snap = readChargerTelemetry();
      if (snap) {
        setCharger(snap);
        const w = snap.watts ?? 0;
        const ma = snap.currentMa ?? 0;
        if (snap.charging && w > 0) {
          setPeakWatts((p) => (w > p ? w : p));
        }
        setWattHistory((prev) => [
          ...prev.slice(-29),
          { t: Date.now(), watts: Math.abs(w), ma: Math.abs(ma) },
        ]);
      }
    };

    sample();
    const id = window.setInterval(sample, 1200);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [subTab]);

  // ---------- 2. NETWORK & GPS STATE ----------
  const [network, setNetwork] = useState<NetworkLabSnapshot | null>(null);
  const [gps, setGps] = useState<GpsFixState>({ status: 'idle' });

  const refreshNetwork = () => {
    setNetwork(readNetworkLabSnapshot());
  };

  useEffect(() => {
    if (subTab === 'network') {
      refreshNetwork();
    }
  }, [subTab]);

  const runGpsLockTest = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps({ status: 'error', error: 'এই ডিভাইসে GPS API পাওয়া যায়নি।' });
      return;
    }
    const start = performance.now();
    setGps({ status: 'searching' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lockSec = Math.round(((performance.now() - start) / 1000) * 10) / 10;
        setGps({
          status: 'locked',
          lat: Math.round(pos.coords.latitude * 10000) / 10000,
          lng: Math.round(pos.coords.longitude * 10000) / 10000,
          accuracyM: Math.round(pos.coords.accuracy),
          lockSec,
        });
      },
      (err) => {
        setGps({
          status: 'error',
          error:
            err.code === 1
              ? 'লোকেশন পারমিশন দেওয়া হয়নি — সেটিংস থেকে চালু করুন।'
              : err.code === 3
              ? 'GPS সিগন্যাল সময় শেষ (খোলা আকাশের নিচে চেষ্টা করুন)।'
              : 'GPS লক করা যায়নি — লোকেশন চালু আছে কি না দেখুন।',
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  // ---------- 3. SPEAKER CLEANER & VIBRATION STATE ----------
  const [cleanMode, setCleanMode] = useState<CleanModeId>('water');
  const [cleanDuration, setCleanDuration] = useState<15 | 30 | 60>(30);
  const [cleanRemaining, setCleanRemaining] = useState(0);
  const [cleaning, setCleaning] = useState(false);
  const [vibeStatus, setVibeStatus] = useState('');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const sweepTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const stopCleaner = () => {
    if (sweepTimerRef.current !== null) {
      window.clearInterval(sweepTimerRef.current);
      sweepTimerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    try {
      oscRef.current?.stop();
    } catch {
      // ignore
    }
    oscRef.current = null;
    try {
      audioCtxRef.current?.close();
    } catch {
      // ignore
    }
    audioCtxRef.current = null;
    setCleaning(false);
    setCleanRemaining(0);
  };

  useEffect(() => {
    return () => {
      stopCleaner();
    };
  }, []);

  const startCleaner = () => {
    stopCleaner();
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      osc.type = cleanMode === 'high' ? 'triangle' : 'sine';
      osc.frequency.value = cleanMode === 'water' ? 165 : cleanMode === 'pulse' ? 140 : cleanMode === 'high' ? 650 : 220;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      audioCtxRef.current = ctx;
      oscRef.current = osc;

      let tick = 0;
      sweepTimerRef.current = window.setInterval(() => {
        tick += 1;
        if (!oscRef.current || !audioCtxRef.current) return;
        const now = audioCtxRef.current.currentTime;
        if (cleanMode === 'dust') {
          const hz = 220 + ((tick * 25) % 200);
          oscRef.current.frequency.setValueAtTime(hz, now);
        } else if (cleanMode === 'pulse') {
          gain.gain.setValueAtTime(tick % 2 === 0 ? 0.9 : 0.05, now);
        } else if (cleanMode === 'water') {
          const wobble = 165 + Math.sin(tick * 0.7) * 8;
          oscRef.current.frequency.setValueAtTime(wobble, now);
        } else {
          gain.gain.setValueAtTime(tick % 3 === 0 ? 0.05 : 0.85, now);
        }
      }, 180);

      setCleaning(true);
      setCleanRemaining(cleanDuration);
      countdownTimerRef.current = window.setInterval(() => {
        setCleanRemaining((prev) => {
          if (prev <= 1) {
            stopCleaner();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      stopCleaner();
    }
  };

  const triggerVibration = (mode: VibrateMode, label: string) => {
    const okNative = nativeVibratePattern(mode);
    if (okNative) {
      setVibeStatus(`${label} চালু হয়েছে (নেটিভ মোটর)`);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const map: Record<VibrateMode, number | number[]> = {
        short: 110,
        double: [90, 80, 90],
        heavy: 550,
        pulse: [120, 70, 120, 70, 120, 70, 180],
        sos: [90, 60, 90, 60, 90, 140, 260, 60, 260, 60, 260],
        stop: 0,
      };
      navigator.vibrate(map[mode]);
      setVibeStatus(`${label} চালু হয়েছে`);
      return;
    }
    setVibeStatus('এই ডিভাইসে ভাইব্রেশন মোটর অ্যাক্সেস নেই');
  };

  // ---------- 4. SECURITY CHECK STATE ----------
  const [secReport, setSecReport] = useState<SecurityCheckResult | null>(null);

  const runSecurityAudit = () => {
    setSecReport(readSecurityCheck());
  };

  useEffect(() => {
    if (subTab === 'security') {
      runSecurityAudit();
    }
  }, [subTab]);

  // ---------- 5. CPU THROTTLING & THERMAL STRESS TEST STATE ----------
  const [cpuDuration, setCpuDuration] = useState<15 | 30 | 60 | 120>(30);
  const [cpuRunning, setCpuRunning] = useState(false);
  const [cpuElapsed, setCpuElapsed] = useState(0);
  const [cpuSamples, setCpuSamples] = useState<CpuSample[]>([]);
  const cpuStopRef = useRef(false);

  const stopCpuTest = () => {
    cpuStopRef.current = true;
    setCpuRunning(false);
  };

  useEffect(() => {
    return () => {
      cpuStopRef.current = true;
    };
  }, []);

  const runCpuStress = async () => {
    if (cpuRunning) return;
    cpuStopRef.current = false;
    setCpuRunning(true);
    setCpuElapsed(0);
    setCpuSamples([]);

    const startAll = performance.now();
    for (let sec = 1; sec <= cpuDuration; sec++) {
      if (cpuStopRef.current) break;

      // Burn real CPU work for ~750ms across small slices so UI stays responsive
      let ops = 0;
      const sliceEnd = performance.now() + 720;
      while (performance.now() < sliceEnd && !cpuStopRef.current) {
        let acc = 0.12345;
        for (let i = 1; i <= 4000; i++) {
          acc = Math.sin(acc + i * 0.0013) * Math.cos(i * 0.0029) + Math.sqrt(i + Math.abs(acc));
        }
        if (acc > -1e9) ops += 1;
      }

      const snap = readChargerTelemetry();
      const tempC = snap ? snap.tempC : null;
      setCpuElapsed(Math.min(cpuDuration, Math.round((performance.now() - startAll) / 1000)));
      setCpuSamples((prev) => [...prev, { sec, ops, tempC }]);

      // Yield briefly to paint frame cleanly
      await new Promise((r) => window.setTimeout(r, 80));
    }

    setCpuRunning(false);
  };

  const cpuStats = useMemo(() => {
    if (!cpuSamples.length) return null;
    const opsList = cpuSamples.map((s) => s.ops);
    const peak = Math.max(...opsList);
    const avg = Math.round(opsList.reduce((a, b) => a + b, 0) / opsList.length);
    const tailSlice = opsList.slice(-Math.min(3, opsList.length));
    const tailAvg = tailSlice.reduce((a, b) => a + b, 0) / tailSlice.length;
    const throttlePct = peak > 0 ? Math.max(0, Math.round(((peak - tailAvg) / peak) * 100)) : 0;

    const temps = cpuSamples.map((s) => s.tempC).filter((t): t is number => t !== null && t > 0);
    const startTemp = temps.length ? temps[0] : null;
    const endTemp = temps.length ? temps[temps.length - 1] : null;
    const tempDelta = startTemp !== null && endTemp !== null ? Math.round((endTemp - startTemp) * 10) / 10 : null;

    let verdict = 'স্থিতিশীল পারফরম্যান্স';
    let color = 'text-emerald-300';
    if (throttlePct >= 25) {
      verdict = 'বেশি থ্রটলিং / অতিরিক্ত তাপমাত্রার প্রভাব';
      color = 'text-rose-300';
    } else if (throttlePct >= 12) {
      verdict = 'মাঝারি থ্রটলিং (স্বাভাবিক দীর্ঘ লোডে)';
      color = 'text-amber-300';
    }

    return { peak, avg, current: opsList[opsList.length - 1], throttlePct, startTemp, endTemp, tempDelta, verdict, color };
  }, [cpuSamples]);

  // SVG path builders
  const wattChartPath = useMemo(() => {
    if (wattHistory.length < 2) return '';
    const maxW = Math.max(10, ...wattHistory.map((s) => s.watts));
    return wattHistory
      .map((s, idx) => {
        const x = (idx / (wattHistory.length - 1)) * 300;
        const y = 92 - (s.watts / maxW) * 78;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [wattHistory]);

  const cpuChartPaths = useMemo(() => {
    if (cpuSamples.length < 2) return { opsPath: '', tempPath: '' };
    const maxOps = Math.max(10, ...cpuSamples.map((s) => s.ops));
    const opsPath = cpuSamples
      .map((s, idx) => {
        const x = (idx / (cpuSamples.length - 1)) * 300;
        const y = 98 - (s.ops / maxOps) * 82;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    const temps = cpuSamples.map((s) => s.tempC).filter((t): t is number => t !== null && t > 0);
    if (temps.length < 2) return { opsPath, tempPath: '' };
    const minT = Math.min(...temps) - 1;
    const maxT = Math.max(...temps) + 1;
    const spanT = Math.max(2, maxT - minT);
    const tempPath = cpuSamples
      .map((s, idx) => {
        const t = s.tempC ?? minT;
        const x = (idx / (cpuSamples.length - 1)) * 300;
        const y = 98 - ((t - minT) / spanT) * 78;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    return { opsPath, tempPath };
  }, [cpuSamples]);

  const subTabs: Array<{ id: LabSubTab; label: string; icon: typeof Zap }> = [
    { id: 'memory', label: 'RAM ও স্টোরেজ', icon: HardDrive },
    { id: 'fingerprint', label: 'ফিঙ্গারপ্রিন্ট', icon: Fingerprint },
    { id: 'charger', label: 'চার্জার (W)', icon: Zap },
    { id: 'network', label: 'নেটওয়ার্ক ও GPS', icon: Wifi },
    { id: 'cleaner', label: 'স্পিকার ও ভাইব্রেশন', icon: Droplets },
    { id: 'security', label: 'সিকিউরিটি', icon: ShieldCheck },
    { id: 'cpu', label: 'CPU থ্রটলিং', icon: Flame },
  ];

  const chargerTier = classifyCharger(charger?.watts ?? null, Boolean(charger?.charging));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-50">
          হার্ডওয়্যার ল্যাব
        </h2>
      </div>

      {/* Horizontal compact scrollable sub-tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                active
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-[#0C121B] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ================= 0. RAM & STORAGE READ/WRITE BENCHMARK ================= */}
      {subTab === 'memory' && (
        <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-4 sm:p-5">
          <MemoryStorageTest
            currentResult={memoryResult}
            onSave={(res) => onSaveMemory?.(res)}
          />
        </section>
      )}

      {/* ================= 0.5. FINGERPRINT & MULTI-TOUCH TEST ================= */}
      {subTab === 'fingerprint' && <FingerprintTesterPanel />}

      {/* ================= 1. CHARGER WATTAGE TEST ================= */}
      {subTab === 'charger' && (
        <section className="space-y-4">
          {!charger && (
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 px-4 py-3 text-xs text-cyan-100">
              প্রিভিউ মোড: রিয়েল চার্জিং কারেন্ট (<span className="font-mono">mA</span>), ভোল্টেজ (<span className="font-mono">mV</span>) ও ওয়াটেজ (<span className="font-mono">W</span>) Android APK-তে চার্জার লাগানোর সাথে সাথে লাইভ আপডেট হবে।
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">লাইভ চার্জিং পাওয়ার</div>
              <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-cyan-300 mt-1">
                {charger?.watts != null ? `${charger.watts.toFixed(1)} W` : '—'}
              </div>
              <div className={`text-[11px] mt-1 font-medium ${chargerTier.color}`}>
                {chargerTier.title}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">কারেন্ট ও পিক ওয়াট</div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-100 mt-1">
                {charger?.currentMa != null ? `${charger.currentMa} mA` : '—'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-emerald-400 mt-1">
                পিক: {peakWatts > 0 ? `${peakWatts.toFixed(1)} W` : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">ভোল্টেজ ও তাপমাত্রা</div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-100 mt-1">
                {charger ? `${charger.voltageMv} mV` : '—'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-amber-300 mt-1">
                {charger ? `${charger.tempC}°C · ${charger.level}%` : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">উৎস ও হেলথ</div>
              <div className="text-sm font-semibold text-slate-100 mt-1">
                {charger ? charger.pluggedType : '—'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {charger ? charger.health : 'অপেক্ষায়'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0C121B] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">লাইভ ওয়াটেজ গ্রাফ (শেষ ৩০ স্যাম্পল)</span>
              <span className="font-mono text-slate-400 tabular-nums">
                {wattHistory.length} পয়েন্ট
              </span>
            </div>
            <svg viewBox="0 0 300 100" className="w-full h-36 rounded-lg bg-[#070C14] border border-slate-800/80">
              <line x1="0" y1="25" x2="300" y2="25" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              <line x1="0" y1="50" x2="300" y2="50" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              <line x1="0" y1="75" x2="300" y2="75" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              {wattChartPath && (
                <path d={wattChartPath} fill="none" stroke="#22D3EE" strokeWidth="2.5" strokeLinejoin="round" />
              )}
            </svg>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              চার্জারের আসল ওয়াটেজ দেখতে ব্যাটারি ২০%–৬৫% অবস্থায় স্ক্রিন চালু রেখে টেস্ট করুন। ৮০%-এর উপরে ব্যাটারি সুরক্ষায় ওয়াটেজ স্বাভাবিকভাবেই কমে যায়।
            </p>
          </div>
        </section>
      )}

      {/* ================= 2. NETWORK, SIM, WI-FI, BT, NFC, GPS ================= */}
      {subTab === 'network' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              সংযোগ, সিগন্যাল (<span className="font-mono">dBm</span>) ও রেডিও হার্ডওয়্যার অবস্থা
            </p>
            <button
              type="button"
              onClick={refreshNetwork}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C121B] px-3 py-1.5 text-xs text-slate-200 cursor-pointer hover:border-cyan-500/50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              রিফ্রেশ
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Wifi className="w-4 h-4 text-cyan-400" /> Wi-Fi সিগন্যাল
              </div>
              <div className="font-mono text-base font-bold text-slate-100">
                {network ? (network.wifiConnected ? `${network.wifiLinkMbps} Mbps` : network.wifiEnabled ? 'চালু (অসংযুক্ত)' : 'বন্ধ') : '—'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-400">
                {network?.wifiConnected
                  ? `${(network.wifiFreqMhz / 1000).toFixed(1)} GHz · ${network.wifiRssiDbm} dBm (${wifiSignalLabel(network.wifiRssiDbm)})`
                  : 'APK-তে লাইভ Wi-Fi স্পিড দেখা যাবে'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Signal className="w-4 h-4 text-emerald-400" /> সিম ও মোবাইল নেটওয়ার্ক
              </div>
              <div className="text-base font-bold text-slate-100">
                {network ? `${network.simCount} SIM · ${network.carrierName}` : '—'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-emerald-300">
                {network
                  ? `${network.networkType}${network.cellularDbm !== null ? ` · ${network.cellularDbm} dBm` : ''}`
                  : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Radio className="w-4 h-4 text-cyan-400" /> সক্রিয় ট্রান্সপোর্ট
              </div>
              <div className="text-base font-bold text-slate-100">
                {network ? network.activeTransport : navigator.onLine ? 'অনলাইন' : 'অফলাইন'}
              </div>
              <div className="text-[11px] text-slate-400">
                এয়ারপ্লেন মোড: {network ? (network.airplaneMode ? 'চালু' : 'বন্ধ') : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Bluetooth className="w-4 h-4 text-sky-400" /> Bluetooth হার্ডওয়্যার
              </div>
              <div className="text-sm font-semibold text-slate-100">
                {network ? (!network.btSupported ? 'সাপোর্টেড নয়' : network.btEnabled ? 'আছে · চালু' : 'আছে · বন্ধ') : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <SmartphoneNfc className="w-4 h-4 text-amber-400" /> NFC চিপ
              </div>
              <div className="text-sm font-semibold text-slate-100">
                {network ? (!network.nfcSupported ? 'এই ফোনে নেই' : network.nfcEnabled ? 'আছে · চালু' : 'আছে · বন্ধ') : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-rose-400" /> GPS স্যাটেলাইট লক
                </span>
                {network && (
                  <span className={network.gpsEnabled ? 'text-emerald-400' : 'text-amber-300'}>
                    {network.gpsEnabled ? 'চালু' : 'বন্ধ'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={runGpsLockTest}
                disabled={gps.status === 'searching'}
                className="w-full min-h-[38px] rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-xs font-semibold text-slate-950 cursor-pointer"
              >
                {gps.status === 'searching' ? 'স্যাটেলাইট খোঁজা হচ্ছে...' : 'GPS সিগন্যাল টেস্ট'}
              </button>
              {gps.status === 'locked' && (
                <div className="font-mono tabular-nums text-[11px] text-emerald-300">
                  লক: {gps.lockSec}s · নির্ভুলতা ±{gps.accuracyM}m ({gps.lat}, {gps.lng})
                </div>
              )}
              {gps.status === 'error' && (
                <div className="text-[11px] text-rose-300">{gps.error}</div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ================= 3. SPEAKER WATER/DUST EJECT & VIBRATION ================= */}
      {subTab === 'cleaner' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                  ডিজিটাল ওয়াটার-ইজেক্ট ও স্পিকার ক্লিনার
                </h3>
              </div>
              {cleaning && (
                <span className="font-mono tabular-nums text-sm font-bold text-cyan-300">
                  {cleanRemaining}s
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {CLEAN_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={cleaning}
                  onClick={() => setCleanMode(m.id)}
                  className={`rounded-xl border p-3 text-left cursor-pointer transition-colors ${
                    cleanMode === m.id
                      ? 'border-cyan-500/60 bg-cyan-500/10'
                      : 'border-slate-800 bg-[#070C14] hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{m.label}</span>
                    <span className="font-mono text-[10px] text-cyan-300">{m.freq}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-snug">{m.desc}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070C14] border border-slate-800">
                {([15, 30, 60] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={cleaning}
                    onClick={() => setCleanDuration(sec)}
                    className={`px-3 py-1 rounded-md font-mono text-xs cursor-pointer ${
                      cleanDuration === sec ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={cleaning ? stopCleaner : startCleaner}
                className={`min-h-[42px] inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold cursor-pointer ${
                  cleaning
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                }`}
              >
                {cleaning ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {cleaning ? 'থামান' : 'ক্লিনার চালু করুন'}
              </button>
            </div>

            {cleaning && (
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-transform duration-500 origin-left"
                  style={{ transform: `scaleX(${cleanRemaining / cleanDuration})` }}
                />
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              সেরা ফলের জন্য ফোনের ভলিউম সর্বোচ্চ করুন এবং স্পিকার নিচের দিকে রেখে চালু করুন।
            </p>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Vibrate className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                ভাইব্রেশন ও হ্যাপটিক মোটর টেস্ট
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {VIBRATE_PATTERNS.map((v) => (
                <button
                  key={v.mode}
                  type="button"
                  onClick={() => triggerVibration(v.mode, v.label)}
                  className="min-h-[44px] rounded-xl border border-slate-800 hover:border-emerald-500/50 bg-[#070C14] px-3.5 py-2.5 flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className="font-medium text-slate-100">{v.label}</span>
                  <span className="font-mono text-[10px] text-emerald-300">{v.hint}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => triggerVibration('stop', 'ভাইব্রেশন বন্ধ')}
                className="min-h-[44px] rounded-xl border border-rose-500/35 bg-rose-950/20 px-3.5 py-2.5 text-xs font-medium text-rose-200 cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>

            {vibeStatus && (
              <div className="text-xs text-emerald-300 font-medium">{vibeStatus}</div>
            )}
            <p className="text-[11px] text-slate-400 leading-relaxed">
              ভাইব্রেশন করার সময় কোনো খটখট বা অস্বাভাবিক ঢিলেঢালা শব্দ হলে মোটর বা বডির স্ক্রু ঢিলা থাকতে পারে।
            </p>
          </div>
        </section>
      )}

      {/* ================= 4. SECURITY & TAMPER AUDIT ================= */}
      {subTab === 'security' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {secReport && secReport.riskScore >= 40 ? (
                <ShieldAlert className="w-5 h-5 text-rose-400" />
              ) : secReport && secReport.riskScore >= 15 ? (
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              )}
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  {secReport ? secReport.riskLevel : 'সিকিউরিটি চেক'}
                </h3>
                {secReport && (
                  <p className="font-mono text-xs text-slate-400 tabular-nums">
                    রিস্ক স্কোর: {secReport.riskScore}/100
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={runSecurityAudit}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              পুনরায় স্ক্যান
            </button>
          </div>

          {!secReport ? (
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 px-4 py-3 text-xs text-cyan-100">
              প্রিভিউ মোড: Root, Bootloader, Developer Mode, USB Debugging ও কাস্টম ROM যাচাই Android APK-তে সরাসরি চলে।
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { label: 'Root স্ট্যাটাস (su / Magisk)', ok: !secReport.isRootedHint, val: secReport.isRootedHint ? 'রুট ইঙ্গিত পাওয়া গেছে' : 'স্বাভাবিক (আনরুট)' },
                  { label: 'Bootloader / Verified Boot', ok: !secReport.bootloaderUnlockedHint, val: secReport.bootloaderUnlockedHint ? 'আনলকড ইঙ্গিত' : secReport.verifiedBootState },
                  { label: 'কাস্টম / আনসাইনড ROM', ok: !secReport.testKeysBuild, val: secReport.testKeysBuild ? 'test-keys পাওয়া গেছে' : 'অফিসিয়াল release-keys' },
                  { label: 'Developer Options', ok: !secReport.devOptionsEnabled, val: secReport.devOptionsEnabled ? 'চালু আছে' : 'বন্ধ' },
                  { label: 'USB Debugging (ADB)', ok: !secReport.usbDebuggingEnabled, val: secReport.usbDebuggingEnabled ? 'চালু (সতর্কতা)' : 'বন্ধ' },
                  { label: 'ডিভাইস সত্যতা (এমুলেটর)', ok: !secReport.isEmulator, val: secReport.isEmulator ? 'ভার্চুয়াল ইঙ্গিত' : 'ফিজিক্যাল ডিভাইস' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-xl border p-4 flex items-start justify-between gap-2 ${
                      item.ok
                        ? 'border-emerald-500/30 bg-[#081512]'
                        : 'border-amber-500/40 bg-amber-950/15'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] text-slate-400">{item.label}</div>
                      <div className={`text-xs sm:text-sm font-semibold mt-1 ${item.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {item.val}
                      </div>
                    </div>
                    {item.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                  </div>
                ))}
              </div>

              {secReport.indicators.length > 0 && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/20 p-4 space-y-1.5 text-xs text-rose-200">
                  <div className="font-semibold">শনাক্তকৃত সতর্কতা:</div>
                  {secReport.indicators.map((ind) => (
                    <div key={ind}>• {ind}</div>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-slate-400 leading-relaxed">
                দ্রষ্টব্য: GitHub থেকে সরাসরি বিল্ড হওয়া debug APK-তে অ্যাপটি নিজে <span className="font-mono">debuggable</span> থাকে (এটা ফোনের সমস্যা নয়)। ব্যাংকিং-লেভেল Play Integrity যাচাই শুধু Play Store ভার্সন থেকে সার্ভার-সাইডে হয়।
              </p>
            </>
          )}
        </section>
      )}

      {/* ================= 5. CPU THROTTLING & THERMAL STRESS TEST ================= */}
      {subTab === 'cpu' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C121B] border border-slate-800">
              {([15, 30, 60, 120] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={cpuRunning}
                  onClick={() => setCpuDuration(sec)}
                  className={`px-3 py-1.5 rounded-md font-mono text-xs cursor-pointer ${
                    cpuDuration === sec ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  {sec === 120 ? '2 মিনিট' : `${sec}s`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={cpuRunning ? stopCpuTest : runCpuStress}
              className={`min-h-[42px] inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold cursor-pointer ${
                cpuRunning
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
              }`}
            >
              {cpuRunning ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {cpuRunning ? `থামান (${cpuElapsed}/${cpuDuration}s)` : 'থ্রটলিং টেস্ট চালান'}
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">থ্রটলিং (পারফরম্যান্স ড্রপ)</div>
              <div className={`font-mono tabular-nums text-2xl font-bold mt-1 ${cpuStats ? cpuStats.color : 'text-slate-200'}`}>
                {cpuStats ? `${cpuStats.throttlePct}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                {cpuStats ? cpuStats.verdict : 'পরীক্ষা শুরু করুন'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">পিক / গড় গতি (ops)</div>
              <div className="font-mono tabular-nums text-xl font-bold text-cyan-300 mt-1">
                {cpuStats ? `${cpuStats.peak} / ${cpuStats.avg}` : '—'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
                বর্তমান: {cpuStats ? cpuStats.current : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">তাপমাত্রা পরিবর্তন</div>
              <div className="font-mono tabular-nums text-xl font-bold text-amber-300 mt-1">
                {cpuStats?.endTemp != null ? `${cpuStats.endTemp}°C` : '—'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
                {cpuStats?.tempDelta != null ? `${cpuStats.tempDelta >= 0 ? '+' : ''}${cpuStats.tempDelta}°C বৃদ্ধি` : 'APK সেন্সর সাপোর্ট'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="text-[11px] text-slate-400">অগ্রগতি</div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-100 mt-1">
                {cpuElapsed}/{cpuDuration}s
              </div>
              <div className="h-1.5 mt-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-transform duration-300 origin-left"
                  style={{ transform: `scaleX(${Math.min(1, cpuElapsed / cpuDuration)})` }}
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0C121B] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-200">লাইভ CPU পারফরম্যান্স ও তাপমাত্রা কার্ভ</span>
              <div className="flex items-center gap-4 text-[11px]">
                <span className="text-cyan-300">● পারফরম্যান্স (ops)</span>
                <span className="text-amber-300">● তাপমাত্রা (°C)</span>
              </div>
            </div>
            <svg viewBox="0 0 300 105" className="w-full h-40 rounded-lg bg-[#070C14] border border-slate-800/80">
              <line x1="0" y1="25" x2="300" y2="25" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              <line x1="0" y1="52" x2="300" y2="52" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              <line x1="0" y1="80" x2="300" y2="80" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              {cpuChartPaths.opsPath && (
                <path d={cpuChartPaths.opsPath} fill="none" stroke="#22D3EE" strokeWidth="2.5" strokeLinejoin="round" />
              )}
              {cpuChartPaths.tempPath && (
                <path d={cpuChartPaths.tempPath} fill="none" stroke="#FBBF24" strokeWidth="2" strokeDasharray="4 2" strokeLinejoin="round" />
              )}
            </svg>
          </div>
        </section>
      )}
    </div>
  );
}
