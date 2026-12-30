import { useEffect, useRef, useState } from 'react';
import type { TouchEvent as ReactTouchEvent } from 'react';
import {
  Fingerprint,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Hand,
  RotateCcw,
} from 'lucide-react';
import {
  BiometricEvent,
  BiometricStatus,
  cancelFingerprintTest,
  readBiometricLastResult,
  readBiometricStatus,
  triggerFingerprintTest,
} from '../utils/nativeBridge';

interface ActiveFinger {
  id: number;
  x: number;
  y: number;
}

export function FingerprintTesterPanel() {
  const [status, setStatus] = useState<BiometricStatus | null>(null);
  const [bioEvent, setBioEvent] = useState<BiometricEvent>({
    state: 'idle',
    message: '',
    latencyMs: 0,
    timestamp: 0,
  });
  const [polling, setPolling] = useState(false);

  // Multi-touch finger counter state
  const [activeFingers, setActiveFingers] = useState<ActiveFinger[]>([]);
  const [peakFingers, setPeakFingers] = useState(0);
  const padRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setStatus(readBiometricStatus());
    return () => {
      cancelFingerprintTest();
    };
  }, []);

  useEffect(() => {
    if (!polling) return;
    const id = window.setInterval(() => {
      const ev = readBiometricLastResult();
      if (!ev) return;
      setBioEvent(ev);
      if (ev.state === 'success' || ev.state === 'error' || ev.state === 'cancelled') {
        setPolling(false);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [polling]);

  const startFingerprintCheck = () => {
    setStatus(readBiometricStatus());
    const launched = triggerFingerprintTest();
    if (!launched) {
      setBioEvent({
        state: 'error',
        message: 'আসল ফিঙ্গারপ্রিন্ট সেন্সর পরীক্ষা Android APK-তে চালু হয়।',
        latencyMs: 0,
        timestamp: Date.now(),
      });
      return;
    }
    setBioEvent({
      state: 'listening',
      message: 'ফোনের ফিঙ্গারপ্রিন্ট সেন্সরে আঙুল দিন...',
      latencyMs: 0,
      timestamp: Date.now(),
    });
    setPolling(true);
  };

  const syncTouches = (e: ReactTouchEvent<HTMLDivElement>) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const list: ActiveFinger[] = [];
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      list.push({
        id: t.identifier,
        x: t.clientX - rect.left,
        y: t.clientY - rect.top,
      });
    }
    setActiveFingers(list);
    if (list.length > peakFingers) {
      setPeakFingers(list.length);
    }
  };

  const maxTouchReported = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;

  return (
    <div className="space-y-5">
      {/* 1. Native Biometric Fingerprint Sensor Tester */}
      <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Fingerprint className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-bold text-slate-100">
                ফিঙ্গারপ্রিন্ট ও বায়োমেট্রিক সেন্সর টেস্ট
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {status ? status.statusText : 'Android APK-তে আসল ফিঙ্গারপ্রিন্ট সেন্সর সরাসরি পরীক্ষা করা হয়'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={startFingerprintCheck}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer whitespace-nowrap"
          >
            <Fingerprint className="w-4 h-4" />
            {bioEvent.state === 'listening' ? 'পুনরায় চালু' : 'ফিঙ্গারপ্রিন্ট টেস্ট'}
          </button>
        </div>

        {/* Hardware Status Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3.5">
            <div className="text-[11px] text-slate-400">ফিঙ্গারপ্রিন্ট সেন্সর</div>
            <div className={`text-sm font-semibold mt-1 ${status?.hasFingerprintHardware ? 'text-emerald-300' : 'text-slate-300'}`}>
              {status ? (status.hasFingerprintHardware ? 'আছে (সক্রিয়)' : 'শনাক্ত হয়নি') : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3.5">
            <div className="text-[11px] text-slate-400">এনরোল অবস্থা</div>
            <div className={`text-sm font-semibold mt-1 ${status?.isEnrolled ? 'text-emerald-300' : 'text-amber-300'}`}>
              {status ? (status.isEnrolled ? 'সেট করা আছে' : 'সেট করা নেই') : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3.5">
            <div className="text-[11px] text-slate-400">ফেস আনলক হার্ডওয়্যার</div>
            <div className="text-sm font-semibold text-slate-100 mt-1">
              {status ? (status.hasFaceHardware ? 'আছে' : 'নেই / OS-নিয়ন্ত্রিত') : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3.5">
            <div className="text-[11px] text-slate-400">আইরিস সেন্সর</div>
            <div className="text-sm font-semibold text-slate-100 mt-1">
              {status ? (status.hasIrisHardware ? 'আছে' : 'নেই') : '—'}
            </div>
          </div>
        </div>

        {/* Interactive Reticle Trigger + Live Status */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#070C14] py-8 px-4 text-center space-y-4">
          <button
            type="button"
            onClick={startFingerprintCheck}
            className={`w-24 h-24 rounded-full border-2 flex items-center justify-center cursor-pointer transition-all ${
              bioEvent.state === 'success'
                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.28)]'
                : bioEvent.state === 'failed' || bioEvent.state === 'error'
                ? 'border-rose-400 bg-rose-500/15 text-rose-300'
                : bioEvent.state === 'listening'
                ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300 animate-pulse shadow-[0_0_28px_rgba(34,211,238,0.3)]'
                : 'border-cyan-500/45 bg-cyan-500/10 text-cyan-300 hover:border-cyan-400'
            }`}
          >
            {bioEvent.state === 'success' ? (
              <CheckCircle2 className="w-11 h-11" />
            ) : bioEvent.state === 'failed' || bioEvent.state === 'error' ? (
              <XCircle className="w-11 h-11" />
            ) : (
              <Fingerprint className="w-11 h-11" />
            )}
          </button>

          <div className="space-y-1">
            <div
              className={`text-sm font-semibold ${
                bioEvent.state === 'success'
                  ? 'text-emerald-300'
                  : bioEvent.state === 'failed' || bioEvent.state === 'error'
                  ? 'text-rose-300'
                  : bioEvent.state === 'listening'
                  ? 'text-cyan-300'
                  : 'text-slate-200'
              }`}
            >
              {bioEvent.message || 'উপরের ফিঙ্গারপ্রিন্ট আইকনে ট্যাপ করে টেস্ট শুরু করুন'}
            </div>
            {bioEvent.state === 'success' && bioEvent.latencyMs > 0 && (
              <div className="font-mono tabular-nums text-xs text-emerald-400">
                রেসপন্স সময়: {bioEvent.latencyMs} ms
              </div>
            )}
          </div>

          {bioEvent.state === 'listening' && (
            <button
              type="button"
              onClick={() => {
                cancelFingerprintTest();
                setPolling(false);
              }}
              className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
            >
              বাতিল করুন
            </button>
          )}
        </div>

        {status && status.hasFingerprintHardware && !status.isEnrolled && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              ফোনের <strong>Settings → Security → Fingerprint</strong> থেকে অন্তত ১টি ফিঙ্গারপ্রিন্ট যোগ করে তারপর আবার টেস্ট করুন।
            </span>
          </div>
        )}
      </section>

      {/* 2. Live Multi-Touch Finger Count Tester (1–10 Fingers) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Hand className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-slate-100">
                মাল্টি-টাচ ফিঙ্গার কাউন্টার (একসাথে সব আঙুল)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                নিচের প্যাডে একসাথে ২, ৫ বা ১০টি আঙুল রাখুন
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveFingers([]);
              setPeakFingers(0);
            }}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070C14] px-3 py-1.5 text-xs text-slate-200 cursor-pointer hover:border-cyan-500/50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            রিসেট
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3">
            <div className="text-[11px] text-slate-400">এখন স্পর্শে</div>
            <div className="font-mono tabular-nums text-2xl font-bold text-cyan-300 mt-0.5">
              {activeFingers.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3">
            <div className="text-[11px] text-slate-400">সর্বোচ্চ আঙুল</div>
            <div className="font-mono tabular-nums text-2xl font-bold text-emerald-300 mt-0.5">
              {peakFingers}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#070C14] p-3">
            <div className="text-[11px] text-slate-400">সিস্টেম সাপোর্ট</div>
            <div className="font-mono tabular-nums text-2xl font-bold text-slate-100 mt-0.5">
              {maxTouchReported > 0 ? maxTouchReported : '—'}
            </div>
          </div>
        </div>

        <div
          ref={padRef}
          onTouchStart={syncTouches}
          onTouchMove={syncTouches}
          onTouchEnd={syncTouches}
          onTouchCancel={syncTouches}
          className="relative h-64 w-full rounded-2xl border border-dashed border-cyan-500/40 bg-[#060A10] touch-none select-none overflow-hidden flex items-center justify-center"
        >
          {activeFingers.length === 0 && (
            <span className="text-xs text-slate-500 pointer-events-none px-4 text-center">
              এখানে একসাথে একাধিক আঙুল চেপে ধরে প্যানেলের মাল্টি-টাচ ক্ষমতা দেখুন
            </span>
          )}
          {activeFingers.map((f, idx) => (
            <div
              key={f.id}
              style={{ left: `${f.x - 28}px`, top: `${f.y - 28}px` }}
              className="pointer-events-none absolute w-14 h-14 rounded-full border-2 border-cyan-300 bg-cyan-500/25 flex items-center justify-center font-mono text-sm font-bold text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.45)]"
            >
              {idx + 1}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
