import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, AlertTriangle, RotateCcw, Maximize2, X } from 'lucide-react';
import { TestResult, TestStatus } from '../../types';

interface TouchTestProps {
  onSave: (result: Omit<TestResult, 'id' | 'updatedAt'>) => void;
  autoFullscreen?: boolean;
}

function requestNativeFullscreen(el?: HTMLElement | null) {
  try {
    const target = el || document.documentElement;
    if (target.requestFullscreen && !document.fullscreenElement) {
      target.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions).catch(() => {});
    }
  } catch {
    // Gracefully stay CSS fixed fullscreen when browser disallows API
  }
}

function exitNativeFullscreen() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch {
    // Safe ignore
  }
}

interface GridSize {
  cols: number;
  rows: number;
}

function calcEdgeToEdgeGrid(): GridSize {
  const w = typeof window !== 'undefined' ? window.innerWidth : 390;
  const h = typeof window !== 'undefined' ? window.innerHeight : 844;
  // Dense enough to catch every small dead spot along edges & corners,
  // while comfortable for smooth finger sweeping.
  const targetCell = w < 640 ? 44 : 62;
  const cols = Math.max(7, Math.min(20, Math.round(w / targetCell)));
  const rows = Math.max(11, Math.min(22, Math.round(h / targetCell)));
  return { cols, rows };
}

export function TouchGridTest({ onSave, autoFullscreen = false }: TouchTestProps) {
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [grid, setGrid] = useState<GridSize>(() => calcEdgeToEdgeGrid());
  const [touched, setTouched] = useState<Set<number>>(new Set());
  const [maxPointers, setMaxPointers] = useState(1);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [lastSavedPct, setLastSavedPct] = useState<number | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastPointRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const touchedRef = useRef<Set<number>>(new Set());
  const completedRef = useRef(false);

  const total = grid.cols * grid.rows;
  const coveragePct = Math.round((touched.size / Math.max(1, total)) * 100);

  const openFullscreenScanner = useCallback(() => {
    const nextGrid = calcEdgeToEdgeGrid();
    setGrid(nextGrid);
    const fresh = new Set<number>();
    touchedRef.current = fresh;
    completedRef.current = false;
    setTouched(fresh);
    setMaxPointers(1);
    setFullscreenOpen(true);
    setTimeout(() => requestNativeFullscreen(stageRef.current), 30);
  }, []);

  const closeFullscreenScanner = useCallback(
    (saveResult: boolean) => {
      exitNativeFullscreen();
      setFullscreenOpen(false);
      setIsPointerDown(false);
      lastPointRef.current.clear();

      if (saveResult) {
        const count = touchedRef.current.size;
        const pct = Math.round((count / Math.max(1, grid.cols * grid.rows)) * 100);
        setLastSavedPct(pct);
        if (pct >= 98) {
          onSave({
            status: TestStatus.PASS,
            score: 100,
            mode: 'auto',
            summary: `ফুল-স্ক্রিন ${grid.cols * grid.rows}/${grid.cols * grid.rows} ডট স্পর্শ সফল (সর্বোচ্চ ${maxPointers}-পয়েন্ট টাচ)`,
            metrics: {
              কভারেজ: `${pct}%`,
              গ্রিড: `${grid.cols}×${grid.rows}`,
              'মাল্টি-টাচ': `${maxPointers}pt`,
            },
          });
        } else if (pct > 0) {
          onSave({
            status: TestStatus.WARN,
            score: Math.max(35, pct),
            mode: 'auto',
            summary: `ফুল-স্ক্রিন টাচ কভারেজ ${pct}% (${count}/${grid.cols * grid.rows} ডট)`,
            metrics: {
              কভারেজ: `${pct}%`,
              গ্রিড: `${grid.cols}×${grid.rows}`,
            },
          });
        }
      }
    },
    [grid, maxPointers, onSave]
  );

  // Sync trail canvas size & resize listener
  useEffect(() => {
    if (!fullscreenOpen) return;
    const resize = () => {
      const c = trailCanvasRef.current;
      if (c) {
        c.width = window.innerWidth;
        c.height = window.innerHeight;
      }
    };
    resize();
    window.addEventListener('resize', resize);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeFullscreenScanner(true);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
    };
  }, [fullscreenOpen, closeFullscreenScanner]);

  // Optional auto-open fullscreen when launched directly
  useEffect(() => {
    if (autoFullscreen) {
      openFullscreenScanner();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFullscreen]);

  const drawTrailSegment = (id: number, x: number, y: number) => {
    const c = trailCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const prev = lastPointRef.current.get(id);
    if (prev) {
      ctx.strokeStyle = 'rgba(34,211,238,0.85)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    lastPointRef.current.set(id, { x, y });
  };

  const markAtClientPos = (clientX: number, clientY: number) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 0 || h <= 0) return;

    const c = Math.max(0, Math.min(grid.cols - 1, Math.floor((clientX / w) * grid.cols)));
    const r = Math.max(0, Math.min(grid.rows - 1, Math.floor((clientY / h) * grid.rows)));
    const idx = r * grid.cols + c;

    if (touchedRef.current.has(idx)) return;
    touchedRef.current.add(idx);
    setTouched(new Set(touchedRef.current));

    if (touchedRef.current.size >= grid.cols * grid.rows && !completedRef.current) {
      completedRef.current = true;
      try {
        navigator.vibrate?.([60, 40, 100]);
      } catch {
        // Safe ignore
      }
      setTimeout(() => closeFullscreenScanner(true), 420);
    }
  };

  const handleTouchEvent = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMaxPointers((prev) => Math.max(prev, e.touches.length));
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      markAtClientPos(t.clientX, t.clientY);
      drawTrailSegment(t.identifier, t.clientX, t.clientY);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      lastPointRef.current.delete(e.changedTouches[i].identifier);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    setIsPointerDown(true);
    markAtClientPos(e.clientX, e.clientY);
    drawTrailSegment(e.pointerId, e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !isPointerDown) return;
    markAtClientPos(e.clientX, e.clientY);
    drawTrailSegment(e.pointerId, e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    setIsPointerDown(false);
    lastPointRef.current.delete(e.pointerId);
  };

  const resetCurrentFullscreen = () => {
    const fresh = new Set<number>();
    touchedRef.current = fresh;
    completedRef.current = false;
    setTouched(fresh);
    const c = trailCanvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    lastPointRef.current.clear();
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-cyan-500/35 bg-[#070E18] p-5 sm:p-6 space-y-4 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl border border-cyan-500/40 bg-cyan-500/10 flex items-center justify-center">
          <Maximize2 className="w-7 h-7 text-cyan-300" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h4 className="text-base sm:text-lg font-bold text-slate-50">
            ১০০% এজ-টু-এজ ফুল-স্ক্রিন ডট টাচ টেস্ট
          </h4>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            অর্ধেক স্ক্রিন নয়—পুরো ডিসপ্লের চার কোণা, ধার, নচ এলাকা ও মাঝখানে প্রতিটি ডটে আঙুল ঘুরিয়ে চেক করবে যেন কোনো অংশই বাদ না থাকে।
          </p>
        </div>

        <button
          type="button"
          onClick={openFullscreenScanner}
          className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-6 py-3 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
          ফুল-স্ক্রিন টাচ স্ক্যান শুরু করুন
        </button>

        {lastSavedPct !== null && (
          <p className="text-xs font-mono text-emerald-300 tabular-nums">
            সর্বশেষ ফুল-স্ক্রিন কভারেজ: {lastSavedPct}%
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() =>
            onSave({
              status: TestStatus.FAIL,
              score: Math.min(35, lastSavedPct ?? 25),
              mode: 'auto',
              summary: 'টাচ স্ক্রিনের কোনো অংশে ডেড জোন বা স্পর্শ সমস্যা পাওয়া গেছে',
              metrics: { কভারেজ: lastSavedPct !== null ? `${lastSavedPct}%` : 'অসমাপ্ত' },
            })
          }
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-300 cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          ডেড জোন পাওয়া গেছে
        </button>
      </div>

      {/* TRUE 100% EDGE-TO-EDGE FULLSCREEN TOUCH DOT MATRIX */}
      {fullscreenOpen && (
        <div
          ref={stageRef}
          role="dialog"
          aria-modal="true"
          aria-label="ফুল-স্ক্রিন টাচ স্ক্রিন ডট টেস্ট"
          className="fixed inset-0 z-[220] w-screen h-[100dvh] bg-[#04070C] overflow-hidden touch-none select-none cursor-crosshair"
          onTouchStart={handleTouchEvent}
          onTouchMove={handleTouchEvent}
          onTouchEnd={handleTouchEnd}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          {/* Full-screen dot matrix touching every pixel edge-to-edge */}
          <div
            className="grid w-full h-full"
            style={{
              gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: total }).map((_, idx) => {
              const active = touched.has(idx);
              const r = Math.floor(idx / grid.cols);
              const c = idx % grid.cols;
              const isEdge = r === 0 || c === 0 || r === grid.rows - 1 || c === grid.cols - 1;
              return (
                <div
                  key={idx}
                  className={`flex items-center justify-center border-[0.5px] transition-colors duration-75 ${
                    active
                      ? 'bg-emerald-500/35 border-emerald-400/50'
                      : isEdge
                      ? 'bg-cyan-950/20 border-cyan-500/20'
                      : 'bg-transparent border-slate-800/70'
                  }`}
                >
                  <span
                    className={`rounded-full transition-transform duration-75 ${
                      active
                        ? 'w-2.5 h-2.5 bg-emerald-300 scale-110'
                        : isEdge
                        ? 'w-1.5 h-1.5 bg-cyan-400/65'
                        : 'w-1 h-1 bg-slate-600/80'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* Live stylus / finger trail canvas overlay */}
          <canvas
            ref={trailCanvasRef}
            className="pointer-events-none fixed inset-0 w-full h-full"
          />

          {/* Non-blocking center readout (pointer-events-none so even center dots under text work!) */}
          <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center p-4 text-center">
            <div className="rounded-2xl bg-[#04070C]/65 border border-cyan-500/25 px-5 py-3 backdrop-blur-sm">
              <div className="font-mono tabular-nums text-4xl font-bold text-slate-50">
                {coveragePct}%
              </div>
              <div className="text-xs text-cyan-300 font-mono tabular-nums mt-0.5">
                {touched.size} / {total} DOT · {maxPointers}pt
              </div>
              <div className="text-[11px] text-slate-300 mt-1">
                চার কোণা ও ধারসহ সব ডট সবুজ করুন
              </div>
            </div>
          </div>

          {/* Minimal floating controls that still allow sweeping edges */}
          <div
            className="fixed bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 z-[230]"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={resetCurrentFullscreen}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0C121B]/90 border border-slate-700 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer backdrop-blur-md"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              রিসেট
            </button>
            <button
              type="button"
              onClick={() => closeFullscreenScanner(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0C121B]/90 border border-cyan-500/50 text-xs text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer backdrop-blur-md"
            >
              <Check className="w-3.5 h-3.5" />
              সেভ ও বের হন
            </button>
            <button
              type="button"
              onClick={() => closeFullscreenScanner(false)}
              aria-label="বাতিল"
              className="min-h-[38px] min-w-[38px] rounded-lg bg-[#0C121B]/90 border border-slate-700 text-slate-300 inline-flex items-center justify-center cursor-pointer backdrop-blur-md"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DisplayTestProps {
  onSave: (result: Omit<TestResult, 'id' | 'updatedAt'>) => void;
}

const SWATCHES = [
  { name: 'লাল (Red)', bg: '#FF0000', text: '#FFFFFF', note: 'কালো/সবুজ ফোঁটা খুঁজুন' },
  { name: 'সবুজ (Green)', bg: '#00FF00', text: '#000000', note: 'উজ্জ্বল বা মৃত পিক্সেল দেখুন' },
  { name: 'নীল (Blue)', bg: '#0000FF', text: '#FFFFFF', note: 'নীল রঙের অসামঞ্জস্যতা দেখুন' },
  { name: 'সাদা (White)', bg: '#FFFFFF', text: '#000000', note: 'হলুদ দাগ বা বার্ন-ইন দেখুন' },
  { name: 'কালো (Black)', bg: '#000000', text: '#FFFFFF', note: 'আলো লিকেজ বা গ্রিন লাইন দেখুন' },
  { name: 'ধূসর (Gray)', bg: '#6B7280', text: '#FFFFFF', note: 'ছায়া বা গোস্ট ইমেজ দেখুন' },
];

export function DisplayColorTest({ onSave }: DisplayTestProps) {
  const [fullscreenIdx, setFullscreenIdx] = useState<number | null>(null);
  const colorStageRef = useRef<HTMLDivElement | null>(null);

  const openColor = (idx: number) => {
    setFullscreenIdx(idx);
    setTimeout(() => requestNativeFullscreen(colorStageRef.current), 30);
  };

  const closeColor = () => {
    exitNativeFullscreen();
    setFullscreenIdx(null);
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-300 leading-relaxed">
        প্রতিটি রঙে ট্যাপ করে ১০০% ফুল-স্ক্রিনে দেখুন। ডেড পিক্সেল, হলুদ ছোপ, হালকা দাগ, শ্যাডো বা সবুজ লাইন চোখে পড়লে তা নোট করুন।
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {SWATCHES.map((sw, idx) => (
          <button
            key={sw.name}
            type="button"
            onClick={() => openColor(idx)}
            className="group rounded-xl border border-slate-800 overflow-hidden text-left hover:border-cyan-500/60 transition-colors cursor-pointer"
          >
            <div
              className="h-24 flex items-center justify-center relative"
              style={{ backgroundColor: sw.bg }}
            >
              <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded bg-black/50 text-white">
                <Maximize2 className="w-3 h-3" /> ফুল-স্ক্রিন
              </span>
            </div>
            <div className="bg-[#0A1018] px-3 py-2">
              <div className="text-xs font-semibold text-slate-100">{sw.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{sw.note}</div>
            </div>
          </button>
        ))}
      </div>

      <div className="border-t border-slate-800/80 pt-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => openColor(0)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
          ফুল-স্ক্রিন পরীক্ষা শুরু
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onSave({
                status: TestStatus.PASS,
                score: 100,
                mode: 'manual',
                summary: 'সবগুলো রঙে ডিসপ্লে পরিষ্কার — কোনো ডেড পিক্সেল বা দাগ পাওয়া যায়নি',
                metrics: { পিক্সেল: 'পরিষ্কার', 'বার্ন-ইন': 'নেই' },
              })
            }
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            ডিসপ্লে একদম ভালো
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                status: TestStatus.FAIL,
                score: 30,
                mode: 'manual',
                summary: 'ডিসপ্লেতে দাগ, শ্যাডো বা ডেড পিক্সেল দেখা গেছে',
                metrics: { অবস্থা: 'সমস্যা শনাক্ত' },
              })
            }
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            দাগ / পিক্সেল সমস্যা
          </button>
        </div>
      </div>

      {fullscreenIdx !== null && (
        <div
          ref={colorStageRef}
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (fullscreenIdx + 1 < SWATCHES.length) {
              setFullscreenIdx(fullscreenIdx + 1);
            } else {
              closeColor();
            }
          }}
          className="fixed inset-0 z-[240] w-screen h-[100dvh] flex flex-col items-center justify-end p-8 cursor-pointer select-none"
          style={{
            backgroundColor: SWATCHES[fullscreenIdx].bg,
            color: SWATCHES[fullscreenIdx].text,
          }}
        >
          <div className="rounded-lg bg-black/55 text-white px-4 py-2 text-xs text-center backdrop-blur-sm">
            {SWATCHES[fullscreenIdx].name} ({fullscreenIdx + 1}/{SWATCHES.length}) · পরবর্তী রঙের জন্য ট্যাপ করুন
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              closeColor();
            }}
            className="mt-3 px-4 py-1.5 rounded-lg bg-black/70 text-white text-xs cursor-pointer"
          >
            বন্ধ করুন
          </button>
        </div>
      )}
    </div>
  );
}
