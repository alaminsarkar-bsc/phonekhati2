import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X, RefreshCw } from 'lucide-react';
import { nativeVibratePattern } from '../utils/nativeBridge';

export type ParsedQrResult =
  | { type: 'wifi'; ssid: string; password: string; raw: string }
  | { type: 'url'; url: string; raw: string }
  | { type: 'text'; raw: string };

function unescapeWifiField(value: string): string {
  return value.replace(/\\([\\;,:"])/g, '$1');
}

export function parseScannedQr(raw: string): ParsedQrResult {
  const trimmed = raw.trim();
  if (/^WIFI:/i.test(trimmed)) {
    const ssidMatch = trimmed.match(/(?:^|;)S:((?:\\.|[^;])*)/i);
    const passMatch = trimmed.match(/(?:^|;)P:((?:\\.|[^;])*)/i);
    const ssid = ssidMatch ? unescapeWifiField(ssidMatch[1]) : '';
    const password = passMatch ? unescapeWifiField(passMatch[1]) : '';
    if (ssid) {
      return { type: 'wifi', ssid, password, raw: trimmed };
    }
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return { type: 'url', url: trimmed, raw: trimmed };
  }
  return { type: 'text', raw: trimmed };
}

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (result: ParsedQrResult) => void;
  title?: string;
}

export function QrScannerModal({
  open,
  onClose,
  onDetected,
  title = 'QR কোড স্ক্যান করুন',
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const firedRef = useRef(false);

  const [error, setError] = useState<string>('');
  const [starting, setStarting] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    firedRef.current = false;
    setError('');
    setStarting(true);

    let cancelled = false;

    const stopAll = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setError('এই ডিভাইসে ক্যামেরা পাওয়া যায়নি');
          setStarting(false);
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setStarting(false);

        let lastScanMs = 0;
        const tick = (now: number) => {
          if (cancelled || firedRef.current) return;
          if (now - lastScanMs > 90 && video.readyState >= video.HAVE_ENOUGH_DATA) {
            lastScanMs = now;
            const canvas = canvasRef.current;
            if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
              const targetW = Math.min(640, video.videoWidth);
              const targetH = Math.round((video.videoHeight * targetW) / video.videoWidth);
              if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const code = jsQR(imgData.data, targetW, targetH, {
                  inversionAttempts: 'attemptBoth',
                });
                if (code && code.data) {
                  firedRef.current = true;
                  if (!nativeVibratePattern('short')) {
                    try {
                      navigator.vibrate?.(70);
                    } catch {
                      // ignore
                    }
                  }
                  const parsed = parseScannedQr(code.data);
                  stopAll();
                  onDetected(parsed);
                  return;
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setError('ক্যামেরা চালু করতে পারমিশন দিন অথবা আবার চেষ্টা করুন');
          setStarting(false);
        }
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stopAll();
    };
  }, [open, attempt, onDetected]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between"
    >
      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between px-4 py-4 bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex items-center gap-2 text-slate-100">
          <Camera className="w-5 h-5 text-cyan-400" />
          <span className="text-sm font-bold">{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="বন্ধ করুন"
          className="w-10 h-10 rounded-full bg-slate-900/80 border border-slate-700 flex items-center justify-center text-slate-100 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Camera Viewfinder */}
      <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="w-full h-full object-cover"
        />
        <canvas ref={canvasRef} className="hidden" />

        {/* Scanning Frame Overlay */}
        {!error && (
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 pointer-events-none">
            <div className="absolute inset-0 rounded-2xl shadow-[0_0_0_9999px_rgba(3,7,14,0.62)]" />
            <div className="absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 border-cyan-400 rounded-tl-2xl" />
            <div className="absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 border-cyan-400 rounded-tr-2xl" />
            <div className="absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 border-cyan-400 rounded-bl-2xl" />
            <div className="absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 border-cyan-400 rounded-br-2xl" />
            <div className="absolute inset-x-3 top-1/2 h-[2px] bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.95)] animate-pulse" />
          </div>
        )}

        {error && (
          <div className="relative z-10 mx-6 max-w-xs rounded-2xl border border-rose-500/40 bg-[#0C121B]/95 p-5 text-center space-y-3">
            <p className="text-sm font-medium text-rose-200">{error}</p>
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              আবার চেষ্টা করুন
            </button>
          </div>
        )}
      </div>

      {/* Bottom Guide */}
      <div className="relative z-10 px-6 pb-8 pt-4 text-center bg-gradient-to-t from-black/85 to-transparent">
        <p className="text-xs sm:text-sm text-slate-200 font-medium">
          {starting
            ? 'ক্যামেরা চালু হচ্ছে...'
            : 'অন্য ফোনের স্ক্রিনে দেখানো হটস্পট QR কোডটি ফ্রেমের মাঝে ধরুন'}
        </p>
      </div>
    </div>
  );
}
