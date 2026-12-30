import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  FileBadge2,
  Crown,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Scan,
  ChevronRight,
  X,
  Smartphone,
  Mic,
  Touchpad,
  Monitor,
  Camera,
  Compass,
  BatteryCharging,
  ClipboardCheck,
  HardDrive,
  Cpu,
  Wrench,
  Share2,
  Lock,
} from 'lucide-react';
import {
  AdConfig,
  AppTab,
  PlanTier,
  SavedReport,
  TestId,
  TestResult,
  TestStatus,
} from './types';
import {
  TEST_META,
  computeWeightedScore,
  createInitialResults,
  decodeReportFromHash,
  detectDeviceInfo,
  playRoboticCue,
  statusGlyph,
  statusLabelBn,
  statusTextColor,
} from './utils/diagnostics';
import { RadarTelemetry } from './components/RadarTelemetry';
import { AudioLoopbackTest } from './components/tests/AudioLoopbackTest';
import { DisplayColorTest, TouchGridTest } from './components/tests/TouchDisplayTests';
import {
  BatteryPowerTest,
  CameraOpticsTest,
  MotionSensorsTest,
  PhysicalChecklistTest,
  SpeakerWaterEjectTool,
} from './components/tests/CameraSensorBatteryTests';
import { ReportCardView } from './components/ReportCardView';
import { MonetizationView, PlansView } from './components/PlansAndMonetizationView';
import { AdSlot } from './components/AdSlot';
import { MemoryStorageTest } from './components/tests/MemoryStorageTest';
import { AutoPilotRunner } from './components/AutoPilotRunner';
import { DeviceInfoView } from './components/DeviceInfoView';
import { HardwareLabView } from './components/HardwareLabView';
import { QuickShareView } from './components/QuickShareView';
import roboticScannerImg from './assets/images/robotic_phone_scanner_1798570362600.jpg';
import appIconMark from './assets/images/phonekhati_icon_mark.png';

const STORAGE_KEY_RESULTS = 'pk_results_v1';
const STORAGE_KEY_HISTORY = 'pk_history_v1';
const STORAGE_KEY_PLAN = 'pk_plan_v1';
const STORAGE_KEY_SHOP = 'pk_shop_v1';
const STORAGE_KEY_AD = 'pk_ad_config_v1';
const STORAGE_KEY_ADMIN_PIN_HASH = 'pk_admin_pin_hash_v1';
const SESSION_KEY_ADMIN_UNLOCKED = 'pk_admin_unlocked_v1';
const DEFAULT_ADMIN_PIN_SEED = ['2', '0', '2', '6'].join('');

async function hashAdminPin(pin: string): Promise<string> {
  const salted = `pk_salt_v1:${pin.trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const data = new TextEncoder().encode(salted);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < salted.length; i += 1) {
    const c = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `fb-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

const DEFAULT_AD_CONFIG: AdConfig = {
  enabled: true,
  adsenseClientId: '',
  adsenseSlotId: '',
  admobBannerUnitId: '',
  mode: 'preview',
};

const TEST_ICONS: Record<TestId, typeof Mic> = {
  memory_storage: HardDrive,
  audio_loopback: Mic,
  touch_grid: Touchpad,
  display_color: Monitor,
  camera_optics: Camera,
  motion_sensors: Compass,
  battery_power: BatteryCharging,
  physical_check: ClipboardCheck,
};

export default function App() {
  const [tab, setTab] = useState<AppTab>('scan');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeTestId, setActiveTestId] = useState<TestId | null>(null);
  const [autoPilotOpen, setAutoPilotOpen] = useState(false);
  const [imei, setImei] = useState('');
  const [verifiedIncoming, setVerifiedIncoming] = useState<SavedReport | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY_ADMIN_UNLOCKED) === '1';
    } catch {
      return false;
    }
  });
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [adminError, setAdminError] = useState('');
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  const deviceInfo = useMemo(() => detectDeviceInfo(), []);

  const [results, setResults] = useState<Record<TestId, TestResult>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_RESULTS);
      return raw ? { ...createInitialResults(), ...JSON.parse(raw) } : createInitialResults();
    } catch {
      return createInitialResults();
    }
  });

  const [history, setHistory] = useState<SavedReport[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_HISTORY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [plan, setPlan] = useState<PlanTier>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_PLAN);
      return raw === 'pro' || raw === 'shop' ? raw : 'free';
    } catch {
      return 'free';
    }
  });

  const [shopName, setShopName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_SHOP) || '';
    } catch {
      return '';
    }
  });

  const [adConfig, setAdConfig] = useState<AdConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_AD);
      return raw ? { ...DEFAULT_AD_CONFIG, ...JSON.parse(raw) } : DEFAULT_AD_CONFIG;
    } catch {
      return DEFAULT_AD_CONFIG;
    }
  });

  // Check incoming QR verify link on mount
  useEffect(() => {
    const checkHash = () => {
      const decoded = decodeReportFromHash(window.location.hash);
      if (decoded) {
        setVerifiedIncoming(decoded);
        setTab('report');
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Persist locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RESULTS, JSON.stringify(results));
    } catch {
      // Ignore quota errors
    }
  }, [results]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history));
    } catch {
      // Ignore
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PLAN, plan);
    } catch {
      // Ignore
    }
  }, [plan]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SHOP, shopName);
    } catch {
      // Ignore
    }
  }, [shopName]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_AD, JSON.stringify(adConfig));
    } catch {
      // Ignore
    }
  }, [adConfig]);

  const summary = useMemo(() => computeWeightedScore(results), [results]);

  const saveTestResult = (id: TestId, partial: Omit<TestResult, 'id' | 'updatedAt'>) => {
    const next: TestResult = {
      ...partial,
      id,
      updatedAt: new Date().toISOString(),
    };
    setResults((prev) => ({ ...prev, [id]: next }));
    playRoboticCue(partial.status === TestStatus.PASS ? 'pass' : 'warn', soundEnabled);
  };

  const startAutoPilot = () => {
    playRoboticCue('scan', soundEnabled);
    setActiveTestId(null);
    setAutoPilotOpen(true);
  };

  const resetAllTests = () => {
    playRoboticCue('tap', soundEnabled);
    setResults(createInitialResults());
  };

  const handleSaveSnapshot = (snap: SavedReport) => {
    setHistory((prev) => {
      const limit = plan === 'free' ? 3 : 50;
      const merged = [snap, ...prev.filter((h) => h.id !== snap.id)];
      return merged.slice(0, limit);
    });
    playRoboticCue('pass', soundEnabled);
  };

  const activeMeta = activeTestId ? TEST_META.find((t) => t.id === activeTestId) : null;

  const desktopNavItems: Array<{ id: AppTab; label: string; icon: typeof Activity }> = [
    { id: 'scan', label: 'স্ক্যান', icon: Activity },
    { id: 'lab', label: 'ল্যাব', icon: Wrench },
    { id: 'share', label: 'শেয়ার', icon: Share2 },
    { id: 'info', label: 'ডিভাইস ইনফো', icon: Cpu },
    { id: 'report', label: 'রিপোর্ট', icon: FileBadge2 },
    { id: 'plans', label: 'প্যাকেজ', icon: Crown },
    ...(isAdmin ? [{ id: 'monetize' as AppTab, label: 'আয় ও অ্যাড', icon: SlidersHorizontal }] : []),
  ];

  const mobileNavItems: Array<{ id: AppTab; mobileLabel: string; icon: typeof Activity }> = [
    { id: 'scan', mobileLabel: 'স্ক্যান', icon: Activity },
    { id: 'lab', mobileLabel: 'ল্যাব', icon: Wrench },
    { id: 'share', mobileLabel: 'শেয়ার', icon: Share2 },
    { id: 'info', mobileLabel: 'ইনফো', icon: Cpu },
    { id: 'report', mobileLabel: 'রিপোর্ট', icon: FileBadge2 },
    ...(isAdmin ? [{ id: 'monetize' as AppTab, mobileLabel: 'অ্যাড', icon: SlidersHorizontal }] : []),
  ];

  const switchTab = (next: AppTab) => {
    if (next === 'monetize' && !isAdmin) return;
    playRoboticCue('tap', soundEnabled);
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (tab === 'monetize' && !isAdmin) {
      setTab('scan');
    }
  }, [tab, isAdmin]);

  const handleLogoTap = () => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
      playRoboticCue('scan', soundEnabled);
      if (isAdmin) {
        switchTab('monetize');
      } else {
        setAdminPinInput('');
        setAdminError('');
        setAdminModalOpen(true);
      }
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
    }, 2200);
    switchTab('scan');
  };

  const handleAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = adminPinInput.trim();
    if (!cleaned) {
      setAdminError('অ্যাডমিন পিন লিখুন।');
      return;
    }
    const inputHash = await hashAdminPin(cleaned);
    let storedHash: string | null = null;
    try {
      storedHash = localStorage.getItem(STORAGE_KEY_ADMIN_PIN_HASH);
    } catch {
      storedHash = null;
    }
    const expectedHash = storedHash || (await hashAdminPin(DEFAULT_ADMIN_PIN_SEED));
    if (inputHash === expectedHash) {
      setIsAdmin(true);
      try {
        sessionStorage.setItem(SESSION_KEY_ADMIN_UNLOCKED, '1');
      } catch {
        // ignore
      }
      setAdminModalOpen(false);
      setAdminPinInput('');
      setAdminError('');
      playRoboticCue('pass', soundEnabled);
      setTab('monetize');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setAdminError('পিন সঠিক নয়। আবার চেষ্টা করুন।');
      playRoboticCue('warn', soundEnabled);
    }
  };

  const handleChangeAdminPin = async (newPin: string): Promise<boolean> => {
    try {
      const nextHash = await hashAdminPin(newPin);
      localStorage.setItem(STORAGE_KEY_ADMIN_PIN_HASH, nextHash);
      playRoboticCue('pass', soundEnabled);
      return true;
    } catch {
      return false;
    }
  };

  const handleAdminLogout = () => {
    setIsAdmin(false);
    try {
      sessionStorage.removeItem(SESSION_KEY_ADMIN_UNLOCKED);
    } catch {
      // ignore
    }
    playRoboticCue('tap', soundEnabled);
    setTab('scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#060A10] text-slate-100 lab-grid flex flex-col">
      {/* Zone-contracted 3-zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-14 bg-[#060A10]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Compact app icon + wordmark (5 rapid taps unlock Admin sign-in) */}
          <button
            type="button"
            onClick={handleLogoTap}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer select-none"
          >
            <img
              src={appIconMark}
              alt="ফোন খাঁটি আইকন"
              className="w-7 h-7 rounded-lg ring-1 ring-cyan-500/30 object-cover shrink-0"
            />
            <span>ফোন খাঁটি</span>
          </button>

          {/* Zone 2: Single-line nav links (desktop) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {desktopNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                  tab === item.id
                    ? 'text-cyan-300 border-cyan-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => {
              if (tab !== 'scan') setTab('scan');
              startAutoPilot();
            }}
            className="min-h-[38px] px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs sm:text-sm font-semibold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            অটো-পাইলট
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12">
        {tab === 'scan' && (
          <div className="space-y-8">
            {/* Compact Native-App Diagnostic Cockpit */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-7 reticle-frame rounded-2xl border border-slate-800 bg-[#0C121B] overflow-hidden relative min-h-[190px] sm:min-h-[215px] flex">
                <img
                  src={roboticScannerImg}
                  alt="ফোন খাঁটি রোবটিক স্ক্যানার"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80"
                />
                {/* Robotic bidirectional optical sweep beam (down then back up) */}
                <div
                  className={`pointer-events-none absolute inset-0 flex items-center animate-scan-sweep ${
                    autoPilotOpen ? 'opacity-100' : 'opacity-85'
                  }`}
                >
                  <div className="w-full h-14 laser-beam-core relative flex items-center">
                    <div className="w-full h-[1.5px] bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.85)]" />
                  </div>
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-[#060A10]/95 via-[#060A10]/35 to-[#060A10]/35" />

                <div className="absolute inset-0 p-4 sm:p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono text-cyan-300">
                    <span className="truncate">{deviceInfo.label}</span>
                    <span className="tabular-nums shrink-0">{deviceInfo.screen}</span>
                  </div>

                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] text-slate-300">হেলথ স্কোর</div>
                      <div className="font-mono tabular-nums text-4xl sm:text-5xl font-bold text-slate-50 leading-none mt-1">
                        {summary.testedCount > 0 ? summary.score : '--'}
                        <span className="text-base text-slate-400 font-normal">/100</span>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs text-slate-300 space-y-0.5">
                      <div>{summary.testedCount}/{TEST_META.length} সম্পন্ন</div>
                      <div className="text-emerald-400">{summary.passedCount} পাস</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] p-4 sm:p-5 flex flex-col justify-between gap-3">
                <button
                  type="button"
                  onClick={startAutoPilot}
                  className="min-h-[54px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-5 py-3 text-base font-bold text-slate-950 transition-colors cursor-pointer"
                >
                  <Scan className="w-5 h-5" />
                  অটো-পাইলট স্ক্যান
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => switchTab('report')}
                    className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 hover:border-cyan-500/50 bg-[#070C14] px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    <FileBadge2 className="w-4 h-4 text-cyan-400" />
                    QR রিপোর্ট
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((s) => !s)}
                    className={`min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap ${
                      soundEnabled
                        ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                        : 'border-slate-700 bg-[#070C14] text-slate-400'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                    {soundEnabled ? 'ভয়েস চালু' : 'মিউট'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono tabular-nums text-[11px] text-slate-400">
                  <div className="rounded-lg bg-[#070C14] border border-slate-800/80 py-2">
                    <div className="text-slate-200 font-semibold">{deviceInfo.platform}</div>
                    <div>OS</div>
                  </div>
                  <div className="rounded-lg bg-[#070C14] border border-slate-800/80 py-2">
                    <div className="text-slate-200 font-semibold">{deviceInfo.cores}</div>
                    <div>CPU</div>
                  </div>
                  <div className="rounded-lg bg-[#070C14] border border-slate-800/80 py-2">
                    <div className="text-slate-200 font-semibold">{deviceInfo.memory}</div>
                    <div>RAM</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Asymmetric Diagnostic Console: Radar + 7 Modules */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Radar Panel */}
              <div className="lg:col-span-4 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-100">
                    ডায়াগনস্টিক রাডার
                  </h2>
                  <button
                    type="button"
                    onClick={resetAllTests}
                    className="text-xs text-slate-400 hover:text-cyan-300 cursor-pointer"
                  >
                    রিসেট
                  </button>
                </div>

                <RadarTelemetry
                  results={results}
                  scanning={autoPilotOpen}
                  overallScore={summary.score}
                  testedCount={summary.testedCount}
                />

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 text-center font-mono tabular-nums">
                  <div>
                    <div className="text-lg font-semibold text-emerald-400">{summary.passedCount}</div>
                    <div className="text-[11px] text-slate-400">পাস</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-amber-400">{summary.warnCount}</div>
                    <div className="text-[11px] text-slate-400">সতর্কতা</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-rose-400">{summary.failCount}</div>
                    <div className="text-[11px] text-slate-400">সমস্যা</div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  সততা নোট: এটি বাস্তবসম্মত সফটওয়্যার + ম্যানুয়াল পরীক্ষা; ১০০% গ্যারান্টি দাবি করে না।
                </p>
              </div>

              {/* Right 7-Test Module Deck */}
              <div className="lg:col-span-8 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-100">
                    পরীক্ষার মডিউলগুলো (যেকোনোটি খুলুন)
                  </h2>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {summary.testedCount}/{TEST_META.length} সম্পন্ন
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#0C121B] divide-y divide-slate-800/80 overflow-hidden">
                  {TEST_META.map((meta) => {
                    const r = results[meta.id];
                    const Icon = TEST_ICONS[meta.id];
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() => {
                          playRoboticCue('tap', soundEnabled);
                          setActiveTestId(meta.id);
                        }}
                        className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/35 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-lg border border-slate-800 bg-[#070C14] flex items-center justify-center shrink-0 group-hover:border-cyan-500/45 transition-colors">
                            <Icon className="w-4 h-4 text-cyan-400" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                              <span className="font-mono text-xs text-slate-500">{meta.order}</span>
                              <span className="truncate">{meta.title}</span>
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5 truncate">
                              {r.status === TestStatus.PENDING ? meta.subtitle : r.summary}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="hidden sm:block text-right">
                            <div className={`text-xs font-semibold ${statusTextColor(r.status)}`}>
                              {statusGlyph(r.status)} {statusLabelBn(r.status)}
                            </div>
                            <div className="text-[11px] text-slate-500">{meta.modeLabel}</div>
                          </div>
                          <span className={`sm:hidden text-xs font-semibold ${statusTextColor(r.status)}`}>
                            {statusGlyph(r.status)}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Pro Speaker Water Eject Tool */}
                <SpeakerWaterEjectTool
                  unlocked={plan === 'pro' || plan === 'shop'}
                  onUnlockClick={() => switchTab('plans')}
                />
              </div>
            </section>

            {/* Minimal, non-intrusive ad slot ONLY for free users */}
            <AdSlot
              plan={plan}
              adConfig={adConfig}
              placementLabel="হোম পেজ নিচে"
              onUpgradeClick={() => switchTab('plans')}
            />
          </div>
        )}

        {tab === 'lab' && (
          <HardwareLabView
            memoryResult={results.memory_storage}
            onSaveMemory={(res) => saveTestResult('memory_storage', res)}
          />
        )}

        {tab === 'share' && <QuickShareView />}

        {tab === 'info' && <DeviceInfoView />}

        {tab === 'report' && (
          <ReportCardView
            results={results}
            deviceLabel={deviceInfo.label}
            imei={imei}
            plan={plan}
            shopName={shopName}
            adConfig={adConfig}
            history={history}
            verifiedIncoming={verifiedIncoming}
            onClearVerified={() => {
              setVerifiedIncoming(null);
              if (window.location.hash.includes('verify=')) {
                window.history.replaceState(null, '', window.location.pathname);
              }
            }}
            onSaveSnapshot={handleSaveSnapshot}
            onDeleteHistory={(id) =>
              setHistory((prev) => prev.filter((item) => item.id !== id))
            }
            onGoToPlans={() => switchTab('plans')}
            onGoToScan={() => switchTab('scan')}
          />
        )}

        {tab === 'plans' && (
          <PlansView
            plan={plan}
            shopName={shopName}
            onPlanChange={(next) => {
              playRoboticCue('pass', soundEnabled);
              setPlan(next);
            }}
            onShopNameChange={setShopName}
          />
        )}

        {tab === 'monetize' && isAdmin && (
          <MonetizationView
            plan={plan}
            adConfig={adConfig}
            onAdConfigChange={setAdConfig}
            onChangeAdminPin={handleChangeAdminPin}
            onAdminLogout={handleAdminLogout}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-800/80 py-5">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 flex items-center justify-between text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5" />
            ফোন খাঁটি — স্মার্টফোন ডায়াগনস্টিক ও QR রিপোর্ট
          </span>
          <span>
            সকল পরীক্ষা সরাসরি আপনার ডিভাইসে অফলাইনে সম্পন্ন হয়
          </span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (Compact h-15 = well under 15% mobile sticky cap with header) */}
      <nav
        aria-label="মোবাইল নেভিগেশন"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#060A10]/95 backdrop-blur-md border-t border-slate-800/90 pb-safe"
      >
        <div className={`grid ${isAdmin ? 'grid-cols-6' : 'grid-cols-5'} h-14`}>
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-cyan-400' : 'text-slate-400'
                }`}
              >
                <Icon className="w-[17px] h-[17px]" />
                <span className="text-[10px] font-medium leading-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Diagnostic Test Full-Screen Modern Console */}
      {activeMeta && activeTestId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#060A10]/95 backdrop-blur-md flex items-center justify-center p-0 sm:p-6"
          onClick={() => setActiveTestId(null)}
        >
          <div
            className="w-full h-[100dvh] sm:h-auto sm:max-w-4xl sm:max-h-[92vh] overflow-y-auto rounded-none sm:rounded-2xl border-0 sm:border sm:border-slate-700/80 bg-[#0A1019] p-5 sm:p-7 flex flex-col justify-between gap-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-xs font-mono text-cyan-400">
                  মডিউল {activeMeta.order} · {activeMeta.modeLabel}
                </div>
                <h3 className="text-lg font-bold text-slate-50 mt-0.5">
                  {activeMeta.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTestId(null)}
                aria-label="বন্ধ করুন"
                className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-800 hover:border-slate-600 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeTestId === 'memory_storage' && (
              <MemoryStorageTest
                currentResult={results.memory_storage}
                onSave={(r) => saveTestResult('memory_storage', r)}
              />
            )}

            {activeTestId === 'audio_loopback' && (
              <AudioLoopbackTest
                currentResult={results.audio_loopback}
                onSave={(r) => saveTestResult('audio_loopback', r)}
              />
            )}

            {activeTestId === 'touch_grid' && (
              <TouchGridTest onSave={(r) => saveTestResult('touch_grid', r)} />
            )}

            {activeTestId === 'display_color' && (
              <DisplayColorTest onSave={(r) => saveTestResult('display_color', r)} />
            )}

            {activeTestId === 'camera_optics' && (
              <CameraOpticsTest onSave={(r) => saveTestResult('camera_optics', r)} />
            )}

            {activeTestId === 'motion_sensors' && (
              <MotionSensorsTest onSave={(r) => saveTestResult('motion_sensors', r)} />
            )}

            {activeTestId === 'battery_power' && (
              <BatteryPowerTest onSave={(r) => saveTestResult('battery_power', r)} />
            )}

            {activeTestId === 'physical_check' && (
              <PhysicalChecklistTest
                imei={imei}
                onImeiChange={setImei}
                onSave={(r) => saveTestResult('physical_check', r)}
              />
            )}
            </div>

            {/* Next Test Navigation */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 text-xs">
              <span className={statusTextColor(results[activeTestId].status)}>
                {statusGlyph(results[activeTestId].status)} বর্তমান অবস্থা:{' '}
                {statusLabelBn(results[activeTestId].status)}
              </span>

              <button
                type="button"
                onClick={() => {
                  const idx = TEST_META.findIndex((t) => t.id === activeTestId);
                  if (idx >= 0 && idx + 1 < TEST_META.length) {
                    setActiveTestId(TEST_META[idx + 1].id);
                  } else {
                    setActiveTestId(null);
                    setTab('report');
                  }
                }}
                className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
              >
                {TEST_META.findIndex((t) => t.id === activeTestId) < TEST_META.length - 1
                  ? 'পরবর্তী পরীক্ষা →'
                  : 'রিপোর্ট কার্ড দেখুন →'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Voice-Guided Sequential Auto-Pilot Overlay */}
      <AutoPilotRunner
        open={autoPilotOpen}
        voiceEnabled={soundEnabled}
        onToggleVoice={() => setSoundEnabled((s) => !s)}
        results={results}
        imei={imei}
        onImeiChange={setImei}
        onSaveResult={saveTestResult}
        onClose={() => setAutoPilotOpen(false)}
        onFinishToReport={() => {
          setAutoPilotOpen(false);
          setTab('report');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      {/* Admin Sign-In Modal (hidden behind 5-tap logo gesture) */}
      {adminModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#060A10]/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAdminModalOpen(false)}
        >
          <form
            onSubmit={handleAdminUnlock}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-700/80 bg-[#0C121B] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl border border-cyan-500/35 bg-cyan-500/10 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5 text-cyan-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-50">অ্যাডমিন সাইন-ইন</h3>
                  <p className="text-xs text-slate-400">বিজ্ঞাপন কন্ট্রোল খুলতে পিন দিন</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                aria-label="বন্ধ করুন"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-pin-field" className="text-xs font-medium text-slate-300">
                অ্যাডমিন পিন
              </label>
              <input
                id="admin-pin-field"
                type="password"
                inputMode="numeric"
                autoFocus
                value={adminPinInput}
                onChange={(e) => {
                  setAdminPinInput(e.target.value);
                  if (adminError) setAdminError('');
                }}
                placeholder="••••"
                className="w-full rounded-xl border border-slate-700 bg-[#070C14] px-4 py-3 text-center font-mono text-lg tracking-[0.35em] text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
              />
              {adminError && (
                <p className="text-xs font-medium text-rose-400 pt-1">{adminError}</p>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-xs font-bold text-slate-950 cursor-pointer"
              >
                আনলক করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
