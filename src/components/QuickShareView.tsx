import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Share2,
  Power,
  FolderPlus,
  Trash2,
  Copy,
  Check,
  Download,
  Upload,
  Wifi,
  QrCode,
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  Package,
  Smartphone,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  ShareServerStatus,
  ShareSharedFile,
  clearNativeSharedFiles,
  isRunningInNativeApk,
  openNativeShareFilePicker,
  readShareServerStatus,
  removeNativeSharedFile,
  startNativeShareServer,
  stopNativeShareServer,
} from '../utils/nativeBridge';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function fileIcon(mime: string, name: string) {
  const lower = `${mime} ${name}`.toLowerCase();
  if (lower.includes('image') || /\.(jpg|jpeg|png|webp|gif|heic)$/.test(lower)) {
    return ImageIcon;
  }
  if (lower.includes('video') || /\.(mp4|mkv|mov|avi|webm|3gp)$/.test(lower)) {
    return Film;
  }
  if (lower.includes('audio') || /\.(mp3|m4a|wav|aac|flac|ogg)$/.test(lower)) {
    return Music;
  }
  if (lower.includes('android.package') || /\.apk$/.test(lower)) {
    return Package;
  }
  return FileText;
}

const EMPTY_STATUS: ShareServerStatus = {
  running: false,
  port: 8787,
  primaryUrl: '',
  urls: [],
  sharedFiles: [],
  receivedFiles: [],
  bytesSent: 0,
  bytesReceived: 0,
  activeTransfers: 0,
};

export function QuickShareView() {
  const isNative = isRunningInNativeApk();
  const [status, setStatus] = useState<ShareServerStatus>(EMPTY_STATUS);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewFiles, setPreviewFiles] = useState<ShareSharedFile[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const syncStatus = useCallback(() => {
    if (!isNative) return;
    const next = readShareServerStatus();
    if (next) {
      setStatus(next);
    }
  }, [isNative]);

  useEffect(() => {
    syncStatus();
    if (!isNative) return;
    const timer = window.setInterval(syncStatus, 1500);
    return () => window.clearInterval(timer);
  }, [isNative, syncStatus]);

  useEffect(() => {
    let active = true;
    const targetUrl = status.running && status.primaryUrl ? status.primaryUrl : '';
    if (!targetUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#030B16',
        light: '#F8FAFC',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [status.running, status.primaryUrl]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const handleToggleServer = () => {
    if (!isNative) {
      showToast('অফলাইন Wi-Fi সার্ভার PhoneKhati Android APK-তে সরাসরি চালু হয়।');
      return;
    }
    setBusy(true);
    try {
      if (status.running) {
        stopNativeShareServer();
        showToast('শেয়ার সার্ভার বন্ধ করা হয়েছে');
      } else {
        const ok = startNativeShareServer();
        showToast(ok ? 'শেয়ার সার্ভার চালু হয়েছে' : 'সার্ভার চালু করা যায়নি, আবার চেষ্টা করুন');
      }
      window.setTimeout(syncStatus, 250);
    } finally {
      setBusy(false);
    }
  };

  const handlePickFiles = () => {
    if (isNative) {
      const opened = openNativeShareFilePicker();
      if (!opened) {
        showToast('ফাইল সিলেক্টর খোলা যায়নি');
      } else {
        window.setTimeout(syncStatus, 1000);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handlePreviewFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const added: ShareSharedFile[] = Array.from(list).map((file, idx) => ({
      id: Date.now() + idx,
      name: file.name,
      sizeBytes: file.size,
      mime: file.type || 'application/octet-stream',
    }));
    setPreviewFiles((prev) => [...added, ...prev].slice(0, 40));
    showToast(`${added.length}টি ফাইল প্রিভিউ তালিকায় যুক্ত হয়েছে`);
    e.target.value = '';
  };

  const handleRemoveShared = (id: number) => {
    if (isNative) {
      removeNativeSharedFile(id);
      syncStatus();
    } else {
      setPreviewFiles((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleClearShared = () => {
    if (isNative) {
      clearNativeSharedFiles();
      syncStatus();
      showToast('শেয়ার তালিকা পরিষ্কার হয়েছে');
    } else {
      setPreviewFiles([]);
    }
  };

  const handleCopyUrl = async (url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast('লিংক কপি হয়েছে');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('লিংক কপি করা যায়নি');
    }
  };

  const sharedList = isNative ? status.sharedFiles : previewFiles;
  const receivedList = status.receivedFiles || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>১০০% বিজ্ঞাপনমুক্ত · কোনো ইন্টারনেট বা ডেটা খরচ নেই</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 flex items-center gap-2.5">
            <Share2 className="w-6 h-6 text-cyan-400 shrink-0" />
            দ্রুত শেয়ার (Wi-Fi / Hotspot)
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            বড় ভিডিও, ছবি, APK বা ডকুমেন্ট সরাসরি লোকাল Wi-Fi বা হটস্পটে পাঠান ও গ্রহণ করুন। অন্য ফোনে অ্যাপ না থাকলেও QR স্ক্যান করেই নেওয়া যাবে।
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleServer}
          disabled={busy}
          className={`min-h-[46px] px-5 py-2.5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
            status.running
              ? 'bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
              : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
          }`}
        >
          <Power className="w-4 h-4" />
          {status.running ? 'সার্ভার বন্ধ করুন' : 'শেয়ার সার্ভার চালু করুন'}
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-medium text-cyan-200">
          {feedback}
        </div>
      )}

      {/* Main Split: QR Connection Panel + Transfer Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: QR + LAN Link */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <QrCode className="w-4 h-4 text-cyan-400" />
              সংযোগ QR কোড
            </div>
            <span
              className={`font-mono text-[11px] font-semibold ${
                status.running ? 'text-emerald-400' : 'text-slate-500'
              }`}
            >
              {status.running ? `● চালু (পোর্ট ${status.port})` : '○ বন্ধ'}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center py-3">
            {status.running && qrDataUrl ? (
              <div className="rounded-2xl bg-slate-50 p-3 shadow-[0_0_24px_rgba(34,211,238,0.16)]">
                <img
                  src={qrDataUrl}
                  alt="ফাইল শেয়ার QR কোড"
                  className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                />
              </div>
            ) : (
              <div className="w-48 h-48 sm:w-52 sm:h-52 rounded-2xl border border-dashed border-slate-700 bg-[#070C14] flex flex-col items-center justify-center text-center px-5 gap-2.5">
                <Wifi className="w-8 h-8 text-slate-600" />
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isNative
                    ? 'উপরে “শেয়ার সার্ভার চালু করুন” চাপলে সাথে সাথে QR কোড তৈরি হবে।'
                    : 'ওয়েব প্রিভিউতে আছেন। আসল QR ও Wi-Fi ফাইল ট্রান্সফার PhoneKhati Android APK-তে চলবে।'}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {status.running && status.primaryUrl ? (
              <>
                <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#070C14] px-3 py-2.5">
                  <span className="font-mono text-xs text-cyan-300 truncate flex-1 select-all">
                    {status.primaryUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(status.primaryUrl)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-[11px] text-slate-100 cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'কপিড' : 'কপি'}
                  </button>
                </div>

                {status.urls.length > 1 && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-500">অন্যান্য ঠিকানা:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {status.urls
                        .filter((u) => u !== status.primaryUrl)
                        .map((u) => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => handleCopyUrl(u)}
                            className="font-mono text-[11px] text-slate-300 hover:text-cyan-300 rounded-md border border-slate-800 bg-[#070C14] px-2 py-1 cursor-pointer"
                          >
                            {u}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-slate-800/80 bg-[#070C14] px-3.5 py-2.5 text-[11px] text-slate-400 leading-relaxed">
                টিপস: ইন্টারনেট না থাকলেও এই ফোনের <strong className="text-slate-200">হটস্পট</strong> চালু করে অন্য ফোন যুক্ত করলে সর্বোচ্চ গতিতে ফাইল শেয়ার হবে।
              </div>
            )}
          </div>
        </section>

        {/* Right: Actions, Stats & Shared Queue */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          {/* Live Stats Row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                পাঠানো হয়েছে
              </div>
              <div className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-50 mt-1">
                {formatBytes(status.bytesSent)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                গ্রহণ করা হয়েছে
              </div>
              <div className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-50 mt-1">
                {formatBytes(status.bytesReceived)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${status.activeTransfers > 0 ? 'animate-spin' : ''}`} />
                সক্রিয় ট্রান্সফার
              </div>
              <div className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-50 mt-1">
                {status.activeTransfers}
              </div>
            </div>
          </div>

          {/* Shared Files Card */}
          <div className="flex-1 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  পাঠানোর ফাইল ({sharedList.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  একাধিক ছবি, ভিডিও, APK বা ডকুমেন্ট একসাথে বাছাই করতে পারবেন
                </p>
              </div>
              <div className="flex items-center gap-2">
                {sharedList.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearShared}
                    className="min-h-[38px] rounded-lg border border-slate-700 hover:border-rose-500/40 px-3 py-1.5 text-xs text-slate-300 hover:text-rose-300 cursor-pointer"
                  >
                    সব মুছুন
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePickFiles}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="w-4 h-4" />
                  ফাইল যোগ করুন
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handlePreviewFileInput}
              className="hidden"
            />

            {sharedList.length === 0 ? (
              <button
                type="button"
                onClick={handlePickFiles}
                className="flex-1 min-h-[130px] rounded-xl border border-dashed border-slate-700/80 hover:border-cyan-500/50 bg-[#070C14] flex flex-col items-center justify-center gap-2 text-center px-4 cursor-pointer transition-colors"
              >
                <FolderPlus className="w-6 h-6 text-cyan-400" />
                <span className="text-xs font-medium text-slate-200">
                  এখানে ট্যাপ করে পাঠানোর ফাইল বাছাই করুন
                </span>
                <span className="text-[11px] text-slate-500">
                  র‍্যাম খরচ না করে সরাসরি স্ট্রিমিংয়ে বড় ফাইল পাঠানো হয়
                </span>
              </button>
            ) : (
              <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#070C14] max-h-64 overflow-y-auto">
                {sharedList.map((file) => {
                  const Icon = fileIcon(file.mime, file.name);
                  return (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#0C121B] border border-slate-800 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {file.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {formatBytes(file.sizeBytes)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveShared(file.id)}
                        aria-label="ফাইল সরান"
                        className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Received Files */}
      <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              প্রাপ্ত ফাইল ({receivedList.length})
            </h3>
            <p className="text-[11px] text-slate-400">
              অন্য ফোন থেকে পাঠানো ফাইল স্বয়ংক্রিয়ভাবে{' '}
              <span className="font-mono text-slate-300">Downloads/PhoneKhati/</span> ফোল্ডারে সেভ হয়
            </p>
          </div>
          {isNative && (
            <button
              type="button"
              onClick={syncStatus}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 hover:border-cyan-500/40 px-2.5 py-1.5 text-[11px] text-slate-300 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              রিফ্রেশ
            </button>
          )}
        </div>

        {receivedList.length === 0 ? (
          <div className="rounded-xl border border-slate-800/80 bg-[#070C14] px-4 py-5 text-center text-xs text-slate-500">
            এখনো কোনো ফাইল গ্রহণ করা হয়নি। অন্য ফোন থেকে QR স্ক্যান করে “ফাইল পাঠান” অপশন ব্যবহার করুন।
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {receivedList.map((rf, idx) => (
              <div
                key={`${rf.name}-${rf.savedAt}-${idx}`}
                className="rounded-xl border border-slate-800 bg-[#070C14] px-3.5 py-2.5 flex items-center gap-3"
              >
                <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">{rf.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {formatBytes(rf.sizeBytes)} · {rf.savedAt}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3-Step Visual Guide */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Wifi className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-100">১. একই নেটওয়ার্কে যুক্ত হোন</div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              দুটি ফোন একই Wi-Fi রাউটারে রাখুন অথবা এক ফোনের হটস্পটে অন্য ফোন কানেক্ট করুন।
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <FolderPlus className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-100">২. সার্ভার চালু ও ফাইল বাছাই</div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              শেয়ার সার্ভার চালু করে পছন্দের ছবি, ভিডিও, APK বা ফাইলগুলো তালিকায় যোগ করুন।
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-100">৩. QR স্ক্যান করে আদান-প্রদান</div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              অন্য ফোন (বা ল্যাপটপ) দিয়ে QR স্ক্যান করুন — কোনো অ্যাপ ছাড়াই সরাসরি ডাউনলোড ও আপলোড।
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
