import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X, RefreshCw, Flashlight } from 'lucide-react';
import { nativeVibratePattern, requestNativeCameraPermission } from '../utils/nativeBridge';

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
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch errors
    }
  };

  useEffect(() => {
    if (!open) return;
    firedRef.current = false;
    setError('');
    setStarting(true);
    setTorchOn(false);
    setTorchSupported(false);

    let cancelled = false;
    let retryTimer: number | null = null;

    const stopAll = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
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

    const getCameraStream = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
          },
          audio: false,
        });
      } catch {
        return await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
    };

    const openCamera = async (permWaitCount: number) => {
      if (cancelled) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('এই ডিভাইসে ক্যামেরা পাওয়া যায়নি');
        setStarting(false);
        return;
      }

      // Trigger native Android runtime CAMERA permission before getUserMedia on first launch
      const hasPerm = requestNativeCameraPermission();
      if (!hasPerm) {
        if (permWaitCount < 10) {
          retryTimer = window.setTimeout(() => {
            openCamera(permWaitCount + 1);
          }, 900);
          return;
        }
        setError('ক্যামেরার পারমিশন Allow দিয়ে আবার চেষ্টা করুন');
        setStarting(false);
        return;
      }

      try {
        const stream = await getCameraStream();
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          if (caps && caps.torch) {
            setTorchSupported(true);
          }
        }

        const video = videoRef.current;
        if (!video) return;
        video.setAttribute('playsinline', 'true');
        video.setAttribute('muted', 'true');
        video.muted = true;
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setStarting(false);

        let lastScanMs = 0;
        const tick = (now: number) => {
          if (cancelled || firedRef.current) return;
          if (now - lastScanMs > 85 && video.readyState >= video.HAVE_ENOUGH_DATA) {
            lastScanMs = now;
            const canvas = canvasRef.current;
            if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
              const targetW = Math.min(540, video.videoWidth);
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
          setError('ক্যামেরা চালু করা যায়নি — পারমিশন দিয়ে আবার চেষ্টা করুন');
          setStarting(false);
        }
      }
    };

    openCamera(0);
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
      className="fixed inset-0 z-50 bg-[#04080F]/95 backdrop-blur-sm flex flex-col items-center justify-between px-5 py-6"
    >
      {/* Header */}
      <div className="w-full max-w-sm flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-slate-100">
          <Camera className="w-5 h-5 text-cyan-400" />
          <span className="text-base font-bold">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          {torchSupported && !error && (
            <button
              type="button"
              onClick={toggleTorch}
              aria-label="ফ্ল্যাশলাইট"
              className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                torchOn
                  ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                  : 'bg-[#0C121B] border-slate-700 text-slate-200'
              }`}
            >
              <Flashlight className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 rounded-full bg-[#0C121B] border border-slate-700 flex items-center justify-center text-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Compact Natural-Angle Square Scanner Viewport (no giant zoom crop!) */}
      <div className="flex flex-col items-center gap-5 w-full max-w-sm">
        <div className="relative w-[280px] h-[280px] sm:w-[320px] sm:h-[320px] rounded-3xl overflow-hidden border border-cyan-500/40 bg-black shadow-[0_0_40px_rgba(34,211,238,0.16)]">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-contain bg-black"
          />
          <canvas ref={canvasRef} className="hidden" />

          {!error && (
            <div className="pointer-events-none absolute inset-4">
              <div className="absolute top-0 left-0 w-8 h-8 border-t-[3.5px] border-l-[3.5px] border-cyan-400 rounded-tl-xl" />
              <div className="absolute top-0 right-0 w-8 h-8 border-t-[3.5px] border-r-[3.5px] border-cyan-400 rounded-tr-xl" />
              <div className="absolute bottom-0 left-0 w-8 h-8 border-b-[3.5px] border-l-[3.5px] border-cyan-400 rounded-bl-xl" />
              <div className="absolute bottom-0 right-0 w-8 h-8 border-b-[3.5px] border-r-[3.5px] border-cyan-400 rounded-br-xl" />
              {!starting && (
                <div className="absolute inset-x-2 top-1/2 h-[2px] bg-cyan-300/90 shadow-[0_0_10px_rgba(34,211,238,0.95)] animate-pulse" />
              )}
            </div>
          )}

          {starting && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65">
              <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
              <span className="text-xs font-medium text-slate-200">ক্যামেরা চালু হচ্ছে...</span>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center bg-[#0C121B]/95">
              <p className="text-xs sm:text-sm font-medium text-rose-200 leading-relaxed">{error}</p>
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

        <p className="text-xs sm:text-sm text-slate-300 text-center leading-relaxed max-w-xs">
          অন্য ফোনের হটস্পট QR কোডটি এই ফ্রেমের মধ্যে ধরুন — স্ক্যান হলেই সরাসরি যুক্ত হয়ে যাবে
        </p>
      </div>

      {/* Bottom Cancel Button */}
      <button
        type="button"
        onClick={onClose}
        className="w-full max-w-sm min-h-[46px] rounded-2xl border border-slate-700 bg-[#0C121B] text-sm font-semibold text-slate-200 cursor-pointer"
      >
        বাতিল করুন
      </button>
    </div>
  );
}
