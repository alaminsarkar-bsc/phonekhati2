import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  RefreshCw,
  Check,
  AlertTriangle,
  Vibrate,
  BatteryCharging,
  ShieldCheck,
  Droplets,
} from 'lucide-react';
import { TestResult, TestStatus } from '../../types';
import { validateImeiLuhn } from '../../utils/diagnostics';

interface GenericTestProps {
  onSave: (result: Omit<TestResult, 'id' | 'updatedAt'>) => void;
}

export function CameraOpticsTest({ onSave }: GenericTestProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [active, setActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resolution, setResolution] = useState<string>('—');
  const [sharpness, setSharpness] = useState<number | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async (mode: 'environment' | 'user') => {
    stopCamera();
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setFacing(mode);
      setActive(true);
      setTimeout(() => {
        if (videoRef.current && videoRef.current.videoWidth > 0) {
          setResolution(`${videoRef.current.videoWidth}×${videoRef.current.videoHeight}`);
        }
      }, 450);
    } catch {
      setErrorMsg('ক্যামেরা চালু করা যায়নি। অনুমতি দেওয়া আছে কি না বা অন্য অ্যাপ ক্যামেরা ব্যবহার করছে কি না দেখুন।');
    }
  };

  const measureSharpness = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    const w = 160;
    const h = 120;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    // Simple gradient edge energy metric (higher = sharper focus)
    let sum = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const gx =
          0.299 * data[i + 4] + 0.587 * data[i + 5] + 0.114 * data[i + 6] - g;
        const gy =
          0.299 * data[i + w * 4] +
          0.587 * data[i + w * 4 + 1] +
          0.114 * data[i + w * 4 + 2] -
          g;
        sum += Math.sqrt(gx * gx + gy * gy);
      }
    }
    const score = Math.min(100, Math.round((sum / (w * h)) * 3.2));
    setSharpness(score);
    setResolution(`${v.videoWidth}×${v.videoHeight}`);
  };

  return (
    <div className="space-y-4">
      <div className="relative rounded-xl border border-slate-800 bg-[#070C14] overflow-hidden aspect-video flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover ${active ? 'block' : 'hidden'}`}
        />
        {!active && (
          <div className="text-center px-4 py-8 text-slate-400">
            <Camera className="w-8 h-8 mx-auto mb-2 text-cyan-400/70" />
            <p className="text-sm">ক্যামেরা চালু করে ফোকাস ও লেন্সের স্পষ্টতা পরীক্ষা করুন</p>
          </div>
        )}
        {active && (
          <div className="absolute top-2.5 left-2.5 rounded bg-black/70 px-2.5 py-1 font-mono text-[11px] text-cyan-300 tabular-nums">
            {facing === 'environment' ? 'REAR' : 'FRONT'} · {resolution}
            {sharpness !== null ? ` · SHARP ${sharpness}` : ''}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => startCamera(facing)}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          {active ? 'পুনরায় চালু' : 'ক্যামেরা চালু করুন'}
        </button>

        <button
          type="button"
          onClick={() => startCamera(facing === 'environment' ? 'user' : 'environment')}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:border-cyan-500/50 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          {facing === 'environment' ? 'ফ্রন্ট ক্যামেরা' : 'ব্যাক ক্যামেরা'}
        </button>

        {active && (
          <button
            type="button"
            onClick={measureSharpness}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-sm text-cyan-300 cursor-pointer"
          >
            শার্পনেস মাপুন
          </button>
        )}
      </div>

      <div className="border-t border-slate-800/80 pt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onSave({
              status: TestStatus.PASS,
              score: sharpness !== null ? Math.max(85, Math.min(100, sharpness + 25)) : 95,
              mode: 'hybrid',
              summary: `ক্যামেরা সচল ও পরিষ্কার (${resolution}${sharpness !== null ? `, ফোকাস ${sharpness}` : ''})`,
              metrics: {
                রেজোলিউশন: resolution,
                শার্পনেস: sharpness !== null ? `${sharpness}/100` : 'চোখে যাচাই',
              },
            });
          }}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          ক্যামেরা ভালো (পাস)
        </button>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onSave({
              status: TestStatus.FAIL,
              score: 25,
              mode: 'hybrid',
              summary: 'ক্যামেরা ঝাপসা, দাগ বা চালু হচ্ছে না',
              metrics: { রেজোলিউশন: resolution },
            });
          }}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          ক্যামেরা সমস্যা
        </button>
      </div>
    </div>
  );
}

export function MotionSensorsTest({ onSave }: GenericTestProps) {
  const [beta, setBeta] = useState(0);
  const [gamma, setGamma] = useState(0);
  const [alpha, setAlpha] = useState(0);
  const [sensorActive, setSensorActive] = useState(false);
  const [vibrateMsg, setVibrateMsg] = useState('');

  useEffect(() => {
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.beta !== null || e.gamma !== null) {
        setSensorActive(true);
        setBeta(Math.round(e.beta || 0));
        setGamma(Math.round(e.gamma || 0));
        setAlpha(Math.round(e.alpha || 0));
      }
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, []);

  const requestMotionPermission = async () => {
    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE.requestPermission === 'function') {
      try {
        const perm = await DOE.requestPermission();
        if (perm === 'granted') setSensorActive(true);
      } catch {
        setVibrateMsg('সেন্সর অনুমতি পাওয়া যায়নি।');
      }
    } else {
      setVibrateMsg('ফোনটি সামান্য ডানে-বামে কাত করে দেখুন। ডেস্কটপে সেন্সর থাকে না।');
    }
  };

  const triggerVibration = () => {
    if ('vibrate' in navigator) {
      const ok = navigator.vibrate([140, 80, 140, 80, 220]);
      setVibrateMsg(
        ok ? 'ভাইব্রেশন কমান্ড পাঠানো হয়েছে — হাতে কম্পন অনুভব করেছেন?' : 'ব্রাউজার ভাইব্রেশন ব্লক করেছে।'
      );
    } else {
      setVibrateMsg('এই ব্রাউজার/ডিভাইস ওয়েব ভাইব্রেশন সাপোর্ট করে না (Android Chrome-এ কাজ করে)।');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
        <div className="rounded-xl border border-slate-800 bg-[#070C14] p-4 flex items-center justify-center h-44 relative overflow-hidden">
          <div className="w-28 h-28 rounded-full border border-cyan-500/35 flex items-center justify-center relative">
            <div className="absolute inset-x-0 top-1/2 h-px bg-slate-700/80" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-slate-700/80" />
            <div
              className="w-16 h-1.5 bg-cyan-400 rounded-full transition-transform duration-100"
              style={{
                transform: `rotate(${Math.max(-45, Math.min(45, gamma))}deg) translateY(${Math.max(
                  -22,
                  Math.min(22, beta / 2)
                )}px)`,
              }}
            />
          </div>
          <span className="absolute bottom-2 right-3 font-mono text-[10px] text-slate-400">
            {sensorActive ? 'GYRO LIVE' : 'STANDBY'}
          </span>
        </div>

        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
            <div className="rounded-lg border border-slate-800 bg-[#0A1018] py-2.5">
              <div className="text-[10px] text-slate-400">ALPHA</div>
              <div className="text-base text-slate-100">{alpha}°</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0A1018] py-2.5">
              <div className="text-[10px] text-slate-400">BETA</div>
              <div className="text-base text-cyan-300">{beta}°</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0A1018] py-2.5">
              <div className="text-[10px] text-slate-400">GAMMA</div>
              <div className="text-base text-emerald-300">{gamma}°</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={triggerVibration}
              className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
            >
              <Vibrate className="w-4 h-4" />
              ভাইব্রেশন টেস্ট
            </button>
            <button
              type="button"
              onClick={requestMotionPermission}
              className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50 cursor-pointer"
            >
              সেন্সর অনুমতি
            </button>
          </div>
          {vibrateMsg && <p className="text-xs text-slate-400">{vibrateMsg}</p>}
        </div>
      </div>

      <div className="border-t border-slate-800/80 pt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() =>
            onSave({
              status: TestStatus.PASS,
              score: sensorActive ? 100 : 88,
              mode: 'auto',
              summary: sensorActive
                ? `জাইরোস্কোপ লাইভ (α:${alpha}° β:${beta}° γ:${gamma}°) ও ভাইব্রেশন নিশ্চিত`
                : 'ভাইব্রেশন/সেন্সর পরীক্ষা ব্যবহারকারী দ্বারা নিশ্চিত',
              metrics: {
                জাইরোস্কোপ: sensorActive ? 'সচল' : 'সীমাবদ্ধ',
                ভাইব্রেশন: 'পাস',
              },
            })
          }
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          সেন্সর ও ভাইব্রেশন ভালো
        </button>
        <button
          type="button"
          onClick={() =>
            onSave({
              status: TestStatus.FAIL,
              score: 30,
              mode: 'auto',
              summary: 'ভাইব্রেশন বা ঘূর্ণন সেন্সরে সমস্যা পাওয়া গেছে',
            })
          }
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          সমস্যা আছে
        </button>
      </div>
    </div>
  );
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

export function BatteryPowerTest({ onSave }: GenericTestProps) {
  const [battery, setBattery] = useState<BatteryManagerLike | null>(null);
  const [supported, setSupported] = useState<boolean | null>(null);

  const readBattery = async () => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof nav.getBattery === 'function') {
      try {
        const b = await nav.getBattery();
        setSupported(true);
        const snap = {
          level: b.level,
          charging: b.charging,
          chargingTime: b.chargingTime,
          dischargingTime: b.dischargingTime,
        };
        setBattery(snap);
        const pct = Math.round(snap.level * 100);
        onSave({
          status: TestStatus.PASS,
          score: 90,
          mode: 'auto',
          summary: `ব্যাটারি ${pct}% (${snap.charging ? 'চার্জ হচ্ছে' : 'ডিসচার্জ হচ্ছে'}) — সাইকেল কাউন্ট OS সীমাবদ্ধ`,
          metrics: {
            চার্জ: `${pct}%`,
            অবস্থা: snap.charging ? 'চার্জিং' : 'সাধারণ',
          },
        });
      } catch {
        setSupported(false);
      }
    } else {
      setSupported(false);
    }
  };

  useEffect(() => {
    readBattery();
  }, []);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-[#0A1018] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl border border-cyan-500/30 bg-cyan-500/10 flex items-center justify-center">
            <BatteryCharging className="w-6 h-6 text-cyan-300" />
          </div>
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-100">
              {battery ? `${Math.round(battery.level * 100)}%` : 'সীমাবদ্ধ'}
            </div>
            <div className="text-xs text-slate-400">
              {battery
                ? battery.charging
                  ? 'চার্জার সংযুক্ত — চার্জ নিচ্ছে'
                  : 'চার্জার খোলা — ব্যাটারিতে চলছে'
                : supported === false
                ? 'এই ব্রাউজার (যেমন Safari/iOS) ব্যাটারি API সীমিত রাখে'
                : 'তথ্য পড়া হচ্ছে...'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={readBattery}
          className="min-h-[40px] rounded-lg border border-slate-700 hover:border-cyan-500/50 px-3.5 py-2 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
        >
          পুনরায় পড়ুন
        </button>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        সততা নোট: ওয়েব ব্রাউজার নিরাপত্তা কারণে আসল ব্যাটারি সাইকেল কাউন্ট বা mAh ক্যাপাসিটি দেয় না। কেনার আগে ১৫–২০ মিনিট ব্যবহার করে দেখুন ব্যাটারি দ্রুত কমছে বা অতিরিক্ত গরম হচ্ছে কি না।
      </p>

      <div className="border-t border-slate-800/80 pt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() =>
            onSave({
              status: TestStatus.PASS,
              score: 92,
              mode: 'auto',
              summary: battery
                ? `চার্জ ${Math.round(battery.level * 100)}%, চার্জিং পোর্ট ও ব্যাকআপ স্বাভাবিক`
                : 'ব্যবহারকারী চার্জিং ও তাপমাত্রা স্বাভাবিক নিশ্চিত করেছেন',
            })
          }
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          চার্জিং ও তাপমাত্রা ভালো
        </button>
        <button
          type="button"
          onClick={() =>
            onSave({
              status: TestStatus.WARN,
              score: 55,
              mode: 'manual',
              summary: 'ব্যাটারি দ্রুত কমে বা চার্জিংয়ে সমস্যা আছে',
            })
          }
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-300 cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          ব্যাটারি দুর্বল / গরম
        </button>
      </div>
    </div>
  );
}

const CHECK_ITEMS = [
  'ফোনের বডি, ফ্রেম ও ব্যাকশেলে বড় দাগ বা ভাঙা নেই',
  'নিচের স্ক্রুতে খোলার দাগ বা রঙ ওঠা চিহ্ন নেই',
  'চার্জিং পোর্ট লুজ নয় ও কেবল শক্তভাবে লাগে',
  'পাওয়ার ও ভলিউম বাটন স্পষ্টভাবে ক্লিক করে',
  'ক্যামেরার কাঁচের ভেতরে ধুলা বা বাষ্প নেই',
  'বক্স/রসিদের IMEI ও ফোনের *#06# IMEI মিলে গেছে',
];

interface PhysicalCheckProps {
  imei: string;
  onImeiChange: (v: string) => void;
  onSave: (result: Omit<TestResult, 'id' | 'updatedAt'>) => void;
}

export function PhysicalChecklistTest({ imei, onImeiChange, onSave }: PhysicalCheckProps) {
  const [checked, setChecked] = useState<boolean[]>(() => CHECK_ITEMS.map(() => false));
  const imeiCheck = imei.trim() ? validateImeiLuhn(imei) : null;
  const checkedCount = checked.filter(Boolean).length;

  const toggle = (i: number) => {
    setChecked((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {CHECK_ITEMS.map((item, i) => (
          <label
            key={item}
            className="flex items-start gap-3 rounded-lg border border-slate-800/90 bg-[#0A1018] px-3.5 py-2.5 cursor-pointer hover:border-slate-700"
          >
            <input
              type="checkbox"
              checked={checked[i]}
              onChange={() => toggle(i)}
              className="mt-1 w-4 h-4 accent-cyan-400 shrink-0"
            />
            <span className="text-sm text-slate-200">{item}</span>
          </label>
        ))}
      </div>

      {/* Real Luhn IMEI Validator */}
      <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3.5 space-y-2">
        <label className="block text-xs text-slate-300 font-medium">
          ঐচ্ছিক IMEI নম্বর (১৫ ডিজিট — *#06# ডায়াল করে নিন)
        </label>
        <input
          type="text"
          inputMode="numeric"
          maxLength={17}
          value={imei}
          onChange={(e) => onImeiChange(e.target.value)}
          placeholder="যেমন: 356938035643809"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono tabular-nums text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
        />
        {imeiCheck && (
          <p
            className={`text-xs flex items-center gap-1.5 ${
              imeiCheck.valid ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{imeiCheck.reason}</span>
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="font-mono text-xs text-slate-400 tabular-nums">
          {checkedCount}/{CHECK_ITEMS.length} চেক নিশ্চিত
        </span>
        <button
          type="button"
          onClick={() => {
            const pct = Math.round((checkedCount / CHECK_ITEMS.length) * 100);
            onSave({
              status:
                pct >= 83
                  ? TestStatus.PASS
                  : pct >= 50
                  ? TestStatus.WARN
                  : TestStatus.MANUAL,
              score: Math.max(20, pct),
              mode: 'manual',
              summary: `ফিজিক্যাল চেকলিস্ট ${checkedCount}/${CHECK_ITEMS.length} পাস${
                imeiCheck?.valid ? ' · IMEI Luhn বৈধ' : ''
              }`,
              metrics: {
                'বডি চেক': `${checkedCount}/${CHECK_ITEMS.length}`,
                IMEI: imeiCheck ? (imeiCheck.valid ? 'বৈধ' : 'অবৈধ') : 'দেওয়া হয়নি',
              },
            });
          }}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
        >
          <Check className="w-4 h-4" />
          চেকলিস্ট সেভ করুন
        </button>
      </div>
    </div>
  );
}

export function SpeakerWaterEjectTool({ unlocked, onUnlockClick }: { unlocked: boolean; onUnlockClick: () => void }) {
  const [running, setRunning] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);

  const runPulse = () => {
    if (!unlocked) {
      onUnlockClick();
      return;
    }
    if (running) {
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      setRunning(false);
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const gain = ctx.createGain();
      const lfoGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 165;
      lfo.frequency.value = 5.5;
      lfoGain.gain.value = 0.25;
      gain.gain.value = 0.45;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      lfo.start();
      setRunning(true);
      setTimeout(() => {
        ctx.close().catch(() => {});
        ctxRef.current = null;
        setRunning(false);
      }, 6000);
    } catch {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0A1018] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-3.5">
        <div className="relative w-11 h-11 rounded-lg border border-cyan-500/35 bg-cyan-500/10 flex items-center justify-center shrink-0">
          {running && (
            <span className="absolute inset-0 rounded-lg border border-cyan-400/70 animate-acoustic-ring" />
          )}
          <Droplets className="w-5 h-5 text-cyan-300" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            স্পিকার ওয়াটার-ইজেক্ট ও ডাস্ট ক্লিনার (প্রো টুল)
          </h3>
          <p className="text-xs text-slate-400">
            <span className="font-mono text-slate-300">165 Hz</span> পালস সাউন্ড দিয়ে স্পিকারের পানি বা হালকা ধুলা বের করতে সাহায্য করে।
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={runPulse}
        className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
          unlocked
            ? running
              ? 'bg-rose-500/20 border border-rose-500/50 text-rose-300'
              : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            : 'border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
        }`}
      >
        {unlocked ? (running ? 'থামান (৬ সে.)' : 'পালস চালু করুন') : 'প্রো প্যাকেজে আনলক'}
      </button>
    </div>
  );
}
