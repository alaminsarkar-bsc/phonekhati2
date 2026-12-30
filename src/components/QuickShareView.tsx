import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Radar,
  Search,
  Send,
  Pencil,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  SharePeer,
  ShareServerStatus,
  ShareSharedFile,
  clearNativeSharedFiles,
  connectNativeSharePeer,
  fetchNativePeerFiles,
  isRunningInNativeApk,
  nativeShareText,
  openNativeShareFilePicker,
  pullNativeFileFromPeer,
  readShareServerStatus,
  removeNativeSharedFile,
  sendNativeFilesToPeer,
  setNativeShareDeviceName,
  startNativeShareServer,
  stopNativeShareServer,
  triggerNativeRadarScan,
} from '../utils/nativeBridge';

const APK_RELEASE_URL =
  'https://github.com/alaminsarkar-bsc/phonekhati2/releases/latest/download/PhoneKhati.apk';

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

function deterministicNodePosition(peer: SharePeer, index: number, total: number) {
  let hash = 0;
  for (let i = 0; i < peer.deviceId.length; i += 1) {
    hash = (hash * 31 + peer.deviceId.charCodeAt(i)) % 360;
  }
  const baseAngle = total > 1 ? (index * 360) / total + (hash % 28) - 14 : hash;
  const rad = ((baseAngle - 90) * Math.PI) / 180;
  const ringDist = index % 2 === 0 ? 58 : 78;
  return {
    x: 110 + Math.cos(rad) * ringDist,
    y: 110 + Math.sin(rad) * ringDist,
  };
}

function looksLikeIpOrUrl(input: string): boolean {
  const trimmed = input.trim().replace(/^https?:\/\//i, '').split('/')[0];
  return /^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?$/.test(trimmed);
}

const EMPTY_STATUS: ShareServerStatus = {
  running: false,
  port: 8787,
  primaryUrl: '',
  urls: [],
  deviceId: '',
  deviceName: 'আমার ফোন',
  radarCode: '----',
  scanningRadar: false,
  peers: [],
  transfer: {
    active: false,
    direction: '',
    label: '',
    doneFiles: 0,
    totalFiles: 0,
    progressPct: 0,
    error: '',
  },
  sharedFiles: [],
  receivedFiles: [],
  bytesSent: 0,
  bytesReceived: 0,
  activeTransfers: 0,
};

type ShareProtocolMode = 'radar' | 'qr';

export function QuickShareView() {
  const isNative = isRunningInNativeApk();
  const [mode, setMode] = useState<ShareProtocolMode>('radar');
  const [status, setStatus] = useState<ShareServerStatus>(EMPTY_STATUS);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewFiles, setPreviewFiles] = useState<ShareSharedFile[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Radar search & direct peer state
  const [searchQuery, setSearchQuery] = useState('');
  const [connectingIp, setConnectingIp] = useState(false);
  const [selectedPeer, setSelectedPeer] = useState<SharePeer | null>(null);
  const [peerFiles, setPeerFiles] = useState<ShareSharedFile[]>([]);
  const [loadingPeerFiles, setLoadingPeerFiles] = useState(false);
  const [peerFilesLoaded, setPeerFilesLoaded] = useState(false);

  // Editable device nickname
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoStartedRef = useRef(false);

  const syncStatus = useCallback(() => {
    if (!isNative) return;
    const next = readShareServerStatus();
    if (next) {
      setStatus(next);
    }
  }, [isNative]);

  // Auto-start server & radar discovery when opening the Share tab in native APK
  useEffect(() => {
    if (!isNative) return;
    if (!autoStartedRef.current) {
      autoStartedRef.current = true;
      const current = readShareServerStatus();
      if (current) {
        setStatus(current);
      }
      if (!current?.running) {
        startNativeShareServer();
      } else {
        triggerNativeRadarScan();
      }
    }
    syncStatus();
    const timer = window.setInterval(syncStatus, 1000);
    return () => window.clearInterval(timer);
  }, [isNative, syncStatus]);

  // Generate offline QR code whenever server URL updates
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
    }, 3000);
  };

  const peers = status.peers || [];

  const filteredPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return peers;
    return peers.filter(
      (p) =>
        p.deviceName.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        `pk-${p.code}`.toLowerCase().includes(q) ||
        p.code.includes(q) ||
        p.ip.includes(q),
    );
  }, [peers, searchQuery]);

  // Keep selectedPeer metadata refreshed from live polling
  useEffect(() => {
    if (!selectedPeer) return;
    const updated = peers.find((p) => p.deviceId === selectedPeer.deviceId || p.ip === selectedPeer.ip);
    if (updated) {
      setSelectedPeer(updated);
    }
  }, [peers, selectedPeer]);

  const handleToggleServer = () => {
    if (!isNative) {
      showToast('অফলাইন Wi-Fi ও রাডার সার্ভার PhoneKhati Android APK-তে সরাসরি চলে।');
      return;
    }
    setBusy(true);
    try {
      if (status.running) {
        stopNativeShareServer();
        setSelectedPeer(null);
        setPeerFiles([]);
        setPeerFilesLoaded(false);
        showToast('শেয়ার সার্ভার ও রাডার বন্ধ করা হয়েছে');
      } else {
        const ok = startNativeShareServer();
        showToast(ok ? 'শেয়ার সার্ভার ও রাডার চালু হয়েছে' : 'সার্ভার চালু করা যায়নি, আবার চেষ্টা করুন');
      }
      window.setTimeout(syncStatus, 250);
    } finally {
      setBusy(false);
    }
  };

  const handleRadarScan = () => {
    if (!isNative) {
      showToast('আসল রাডার স্ক্যান PhoneKhati Android APK-তে কাজ করে।');
      return;
    }
    if (!status.running) {
      startNativeShareServer();
    } else {
      triggerNativeRadarScan();
    }
    showToast('একই Wi-Fi / হটস্পটে থাকা অন্য ফোন খোঁজা হচ্ছে...');
    window.setTimeout(syncStatus, 300);
  };

  const handleDirectIpConnect = () => {
    const raw = searchQuery.trim();
    if (!raw) return;
    if (!isNative) {
      showToast('IP দিয়ে সরাসরি সংযোগ PhoneKhati Android APK-তে চালু হবে।');
      return;
    }
    setConnectingIp(true);
    try {
      if (!status.running) startNativeShareServer();
      const res = connectNativeSharePeer(raw);
      syncStatus();
      if (res.ok) {
        showToast(`সফলভাবে যুক্ত হয়েছে: ${res.url || raw}`);
      } else {
        showToast(res.error || 'এই ঠিকানায় PhoneKhati শেয়ার চালু পাওয়া যায়নি');
      }
    } finally {
      setConnectingIp(false);
    }
  };

  const handleSelectPeer = (peer: SharePeer) => {
    setSelectedPeer(peer);
    setPeerFiles([]);
    setPeerFilesLoaded(false);
  };

  const handleLoadPeerFiles = (peer: SharePeer) => {
    if (!isNative) return;
    setLoadingPeerFiles(true);
    try {
      const res = fetchNativePeerFiles(peer.url);
      setPeerFiles(res.sharedFiles || []);
      setPeerFilesLoaded(true);
      if (!res.ok) {
        showToast('অন্য ফোনের ফাইল তালিকা পাওয়া যায়নি');
      }
    } finally {
      setLoadingPeerFiles(false);
    }
  };

  const handleSendAllToPeer = (peer: SharePeer) => {
    if (!isNative) return;
    if (sharedList.length === 0) {
      showToast('পাঠানোর আগে অন্তত ১টি ফাইল যোগ করুন');
      return;
    }
    const ok = sendNativeFilesToPeer(peer.url);
    if (ok) {
      showToast(`${peer.deviceName}-এ সরাসরি ফাইল পাঠানো শুরু হয়েছে`);
      window.setTimeout(syncStatus, 250);
    }
  };

  const handlePullPeerFile = (peer: SharePeer, file: ShareSharedFile) => {
    if (!isNative) return;
    const ok = pullNativeFileFromPeer(peer.url, file.id, file.name);
    if (ok) {
      showToast(`নামানো হচ্ছে: ${file.name}`);
      window.setTimeout(syncStatus, 250);
    }
  };

  const handleSaveName = () => {
    const cleaned = draftName.trim();
    if (!cleaned) {
      setEditingName(false);
      return;
    }
    if (isNative) {
      setNativeShareDeviceName(cleaned);
      syncStatus();
    } else {
      setStatus((prev) => ({ ...prev, deviceName: cleaned }));
    }
    setEditingName(false);
    showToast(`রাডার নাম আপডেট হয়েছে: ${cleaned}`);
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

  const handleCopyText = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(text);
      showToast(`${label} কপি হয়েছে`);
      window.setTimeout(() => setCopiedUrl((c) => (c === text ? null : c)), 1800);
    } catch {
      showToast('কপি করা যায়নি');
    }
  };

  const handleShareLinkSheet = (url: string) => {
    const text = `ফোন খাঁটি দ্রুত শেয়ার লিংক:\n${url}\n\nএকই Wi-Fi বা হটস্পটে থেকে ব্রাউজারে এই লিংক খুললেই অ্যাড ছাড়াই ফাইল নিতে ও পাঠাতে পারবেন।`;
    if (isNative && nativeShareText('ফোন খাঁটি দ্রুত শেয়ার', text)) {
      return;
    }
    handleCopyText(text, 'শেয়ার মেসেজ');
  };

  const sharedList = isNative ? status.sharedFiles : previewFiles;
  const receivedList = status.receivedFiles || [];
  const transfer = status.transfer;
  const queryIsIp = looksLikeIpOrUrl(searchQuery);

  return (
    <div className="space-y-5">
      {/* Top Identity & Power Bar */}
      <div className="rounded-2xl border border-slate-800 bg-[#0C121B] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>১০০% বিজ্ঞাপনমুক্ত · ডুয়াল-প্রোটোকল অফলাইন ট্রান্সফার</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-50 flex items-center gap-2">
              <Share2 className="w-5 h-5 text-cyan-400 shrink-0" />
              দ্রুত শেয়ার
            </h2>
            <span className="font-mono text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-md px-2 py-0.5">
              ID: PK-{status.radarCode || '----'}
            </span>
            {editingName ? (
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="text"
                  value={draftName}
                  maxLength={28}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                  }}
                  placeholder="ফোনের নাম"
                  className="rounded-md border border-cyan-500/50 bg-[#070C14] px-2.5 py-1 text-xs text-slate-100 focus:outline-none w-36"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="rounded-md bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 cursor-pointer"
                >
                  সেভ
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftName(status.deviceName || 'আমার ফোন');
                  setEditingName(true);
                }}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-cyan-300 cursor-pointer"
              >
                <span className="truncate max-w-[160px]">{status.deviceName || 'আমার ফোন'}</span>
                <Pencil className="w-3 h-3 shrink-0" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`font-mono text-[11px] font-semibold hidden sm:inline ${
              status.running ? 'text-emerald-400' : 'text-slate-500'
            }`}
          >
            {status.running ? `● চালু (${status.port})` : '○ বন্ধ'}
          </span>
          <button
            type="button"
            onClick={handleToggleServer}
            disabled={busy}
            className={`min-h-[42px] px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              status.running
                ? 'bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            <Power className="w-4 h-4" />
            {status.running ? 'সার্ভার বন্ধ করুন' : 'শেয়ার চালু করুন'}
          </button>
        </div>
      </div>

      {/* Dual Protocol Switcher */}
      <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl border border-slate-800 bg-[#0A1019]">
        <button
          type="button"
          onClick={() => setMode('radar')}
          className={`min-h-[46px] rounded-xl px-3 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            mode === 'radar'
              ? 'bg-cyan-500/15 border border-cyan-400/50 text-cyan-200'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Radar className="w-4 h-4 shrink-0" />
          <span className="truncate">রাডার (অ্যাপ ↔ অ্যাপ)</span>
          {peers.length > 0 && (
            <span className="font-mono text-[11px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded-md">
              {peers.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMode('qr')}
          className={`min-h-[46px] rounded-xl px-3 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            mode === 'qr'
              ? 'bg-cyan-500/15 border border-cyan-400/50 text-cyan-200'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <QrCode className="w-4 h-4 shrink-0" />
          <span className="truncate">QR ও লিংক (অ্যাপ ছাড়াই)</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-medium text-cyan-200">
          {feedback}
        </div>
      )}

      {/* Live Direct Transfer Progress Banner */}
      {transfer && (transfer.active || transfer.error) && (
        <div
          className={`rounded-2xl border p-4 space-y-2 ${
            transfer.error && !transfer.active
              ? 'border-rose-500/40 bg-rose-500/10'
              : 'border-cyan-500/40 bg-cyan-500/10'
          }`}
        >
          <div className="flex items-center justify-between gap-3 text-xs font-semibold">
            <span className="text-slate-100 truncate">
              {transfer.active
                ? `${transfer.direction === 'send' ? 'পাঠানো হচ্ছে' : 'নেওয়া হচ্ছে'} (${transfer.doneFiles}/${transfer.totalFiles}): ${transfer.label}`
                : transfer.error}
            </span>
            {transfer.active && (
              <span className="font-mono text-cyan-300 shrink-0">{transfer.progressPct}%</span>
            )}
          </div>
          {transfer.active && (
            <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${Math.max(4, transfer.progressPct)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* PROTOCOL 1: SHAREit-STYLE LIVE RADAR DISCOVERY (PhoneKhati ↔ PhoneKhati) */}
      {mode === 'radar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Live Spinning Sonar Radar */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Radar className={`w-4 h-4 text-cyan-400 ${status.running ? 'animate-pulse' : ''}`} />
                লাইভ ডিভাইস রাডার
              </div>
              <button
                type="button"
                onClick={handleRadarScan}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${status.scanningRadar ? 'animate-spin' : ''}`} />
                {status.scanningRadar ? 'খোঁজা হচ্ছে...' : 'রাডার স্ক্যান'}
              </button>
            </div>

            <div className="flex flex-col items-center justify-center py-1">
              <div className="relative w-[228px] h-[228px] sm:w-[248px] sm:h-[248px]">
                <svg viewBox="0 0 220 220" className="w-full h-full">
                  <defs>
                    <radialGradient id="pkSonarBg" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="rgba(34,211,238,0.14)" />
                      <stop offset="70%" stopColor="rgba(6,10,16,0.2)" />
                      <stop offset="100%" stopColor="rgba(6,10,16,0.85)" />
                    </radialGradient>
                    <linearGradient id="pkSweepWedge" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="rgba(34,211,238,0.0)" />
                      <stop offset="100%" stopColor="rgba(34,211,238,0.42)" />
                    </linearGradient>
                  </defs>

                  <circle cx="110" cy="110" r="102" fill="url(#pkSonarBg)" stroke="rgba(30,41,59,0.9)" strokeWidth="1" />
                  <circle cx="110" cy="110" r="78" fill="none" stroke="rgba(34,211,238,0.18)" strokeDasharray="3 4" />
                  <circle cx="110" cy="110" r="54" fill="none" stroke="rgba(34,211,238,0.22)" />
                  <circle cx="110" cy="110" r="30" fill="none" stroke="rgba(34,211,238,0.28)" />
                  <line x1="8" y1="110" x2="212" y2="110" stroke="rgba(51,65,85,0.45)" strokeWidth="1" />
                  <line x1="110" y1="8" x2="110" y2="212" stroke="rgba(51,65,85,0.45)" strokeWidth="1" />

                  {/* Rotating SHAREit-style sweep */}
                  {status.running && (
                    <g>
                      <path
                        d="M110,110 L110,10 A100,100 0 0,1 180,39 Z"
                        fill="url(#pkSweepWedge)"
                      />
                      <line
                        x1="110"
                        y1="110"
                        x2="110"
                        y2="10"
                        stroke="rgba(34,211,238,0.85)"
                        strokeWidth="1.5"
                      />
                      <animateTransform
                        attributeName="transform"
                        type="rotate"
                        from="0 110 110"
                        to="360 110 110"
                        dur={status.scanningRadar ? '2s' : '3.8s'}
                        repeatCount="indefinite"
                      />
                    </g>
                  )}

                  {/* Center Self Node */}
                  <circle cx="110" cy="110" r="16" fill="#0C121B" stroke="#22D3EE" strokeWidth="2" />
                  <text
                    x="110"
                    y="114"
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize="8.5"
                    fontFamily="monospace"
                    fontWeight="700"
                  >
                    আমি
                  </text>
                </svg>

                {/* Discovered Peer Nodes plotted on Radar */}
                {filteredPeers.map((peer, idx) => {
                  const pos = deterministicNodePosition(peer, idx, filteredPeers.length);
                  const isSel = selectedPeer?.deviceId === peer.deviceId;
                  return (
                    <button
                      key={peer.deviceId}
                      type="button"
                      onClick={() => handleSelectPeer(peer)}
                      style={{
                        left: `${(pos.x / 220) * 100}%`,
                        top: `${(pos.y / 220) * 100}%`,
                      }}
                      className={`-translate-x-1/2 -translate-y-1/2 absolute flex flex-col items-center gap-0.5 cursor-pointer group ${
                        isSel ? 'z-20' : 'z-10'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-transform group-hover:scale-110 shadow-lg ${
                          isSel
                            ? 'bg-emerald-500 border-emerald-200 text-slate-950 scale-110'
                            : 'bg-[#0C1824] border-emerald-400 text-emerald-300'
                        }`}
                      >
                        <Smartphone className="w-4 h-4" />
                      </span>
                      <span className="max-w-[78px] truncate rounded bg-[#060A10]/90 border border-slate-700 px-1.5 py-0.5 text-[9px] font-semibold text-slate-100">
                        {peer.deviceName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-center text-[11px] text-slate-400 leading-relaxed">
              {isNative
                ? status.running
                  ? filteredPeers.length > 0
                    ? 'রাডারে থাকা যেকোনো ফোনে ট্যাপ করলেই সরাসরি ফাইল পাঠানো বা নেওয়া যাবে।'
                    : 'পাশের অন্য ফোনে PhoneKhati খুলে “শেয়ার” ট্যাবে থাকলে এখানে নিজে থেকেই ভেসে উঠবে।'
                  : 'রাডার চালু করতে উপরে “শেয়ার চালু করুন” বাটনে চাপ দিন।'
                : 'ওয়েব প্রিভিউতে আছেন। আসল Wi-Fi রাডার খোঁজা PhoneKhati Android APK-তে চলবে।'}
            </p>
          </section>

          {/* Right: Search Bar + Discovered Peers + Direct Transfer Actions */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col gap-4">
            {/* Search & Direct IP Connect */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  ডিভাইস সার্চ ও সরাসরি সংযোগ
                </h3>
                <span className="font-mono text-[11px] text-slate-400">
                  {filteredPeers.length}টি পাওয়া গেছে
                </span>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && queryIsIp) handleDirectIpConnect();
                    }}
                    placeholder="নাম, PK-আইডি বা IP (যেমন 192.168.1.15) লিখুন"
                    className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#070C14] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                {queryIsIp && (
                  <button
                    type="button"
                    onClick={handleDirectIpConnect}
                    disabled={connectingIp}
                    className="min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 text-xs font-bold text-slate-950 cursor-pointer whitespace-nowrap"
                  >
                    {connectingIp ? 'যুক্ত হচ্ছে...' : 'যুক্ত হোন'}
                  </button>
                )}
              </div>
            </div>

            {/* Selected Peer Direct Transfer Card */}
            {selectedPeer && (
              <div className="rounded-xl border border-emerald-500/40 bg-[#08151B] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center shrink-0">
                      <Smartphone className="w-5 h-5 text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-50 truncate">
                        {selectedPeer.deviceName}
                      </div>
                      <div className="font-mono text-[11px] text-emerald-300/90">
                        PK-{selectedPeer.code} · {selectedPeer.ip}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPeer(null)}
                    aria-label="বন্ধ করুন"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSendAllToPeer(selectedPeer)}
                    disabled={Boolean(transfer?.active)}
                    className="min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-slate-950 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    সব ফাইল পাঠান ({sharedList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadPeerFiles(selectedPeer)}
                    disabled={loadingPeerFiles}
                    className="min-h-[42px] rounded-xl border border-emerald-500/45 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {loadingPeerFiles ? 'লোড হচ্ছে...' : 'তাদের ফাইল দেখুন ও নিন'}
                  </button>
                </div>

                {peerFilesLoaded && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-300">
                      {selectedPeer.deviceName}-এর শেয়ার করা ফাইল ({peerFiles.length}):
                    </div>
                    {peerFiles.length === 0 ? (
                      <div className="text-[11px] text-slate-500 py-2">
                        এই ফোনে এখন কোনো ফাইল যোগ করা হয়নি।
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#060A10] max-h-44 overflow-y-auto">
                        {peerFiles.map((pf) => {
                          const Icon = fileIcon(pf.mime, pf.name);
                          return (
                            <div
                              key={pf.id}
                              className="flex items-center justify-between gap-2 px-3 py-2"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs text-slate-100 truncate">{pf.name}</div>
                                  <div className="font-mono text-[10px] text-slate-500">
                                    {formatBytes(pf.sizeBytes)}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handlePullPeerFile(selectedPeer, pf)}
                                disabled={Boolean(transfer?.active)}
                                className="rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-2.5 py-1 text-[11px] font-bold text-slate-950 cursor-pointer shrink-0"
                              >
                                নিন
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Discovered Peers List */}
            {filteredPeers.length === 0 ? (
              <div className="flex-1 min-h-[150px] rounded-xl border border-dashed border-slate-700/80 bg-[#070C14] flex flex-col items-center justify-center text-center px-5 py-6 gap-2.5">
                <Wifi className="w-7 h-7 text-slate-600" />
                <div className="text-xs font-semibold text-slate-200">
                  এখনো কোনো PhoneKhati ডিভাইস পাওয়া যায়নি
                </div>
                <p className="text-[11px] text-slate-400 max-w-sm leading-relaxed">
                  দুটো ফোনেই একই Wi-Fi বা হটস্পট চালু রেখে “শেয়ার” ট্যাব খুলুন, অথবা অন্য ফোনে অ্যাপ না থাকলে উপরের{' '}
                  <button
                    type="button"
                    onClick={() => setMode('qr')}
                    className="text-cyan-400 underline cursor-pointer"
                  >
                    QR ও লিংক
                  </button>{' '}
                  অপশন ব্যবহার করুন।
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {filteredPeers.map((peer) => {
                  const active = selectedPeer?.deviceId === peer.deviceId;
                  return (
                    <button
                      key={peer.deviceId}
                      type="button"
                      onClick={() => handleSelectPeer(peer)}
                      className={`w-full rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                        active
                          ? 'border-emerald-400/70 bg-emerald-500/10'
                          : 'border-slate-800 bg-[#070C14] hover:border-cyan-500/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#0C1824] border border-emerald-400/50 flex items-center justify-center shrink-0">
                          <Smartphone className="w-4 h-4 text-emerald-300" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {peer.deviceName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            PK-{peer.code} · {peer.ip}
                            {peer.sharedCount > 0 ? ` · ${peer.sharedCount}টি ফাইল` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="rounded-lg bg-cyan-500/15 border border-cyan-500/35 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 shrink-0">
                        যুক্ত হোন
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* PROTOCOL 2: UNIVERSAL QR CODE & COPY-LINK (NO APP NEEDED) */}
      {mode === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col items-center justify-center gap-4">
            <div className="w-full flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <QrCode className="w-4 h-4 text-cyan-400" />
                স্ক্যান করলেই সংযোগ
              </div>
              <span className="text-[11px] text-emerald-400 font-medium">যেকোনো ফোন / PC</span>
            </div>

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
                    ? 'উপরে “শেয়ার চালু করুন” চাপলেই এখানে অফলাইন QR কোড তৈরি হবে।'
                    : 'ওয়েব প্রিভিউতে আছেন। আসল QR ও অফলাইন লিংক PhoneKhati Android APK-তে চলবে।'}
                </p>
              </div>
            )}

            <p className="text-[11px] text-center text-slate-400 leading-relaxed">
              অন্য ফোনের ক্যামেরা দিয়ে QR স্ক্যান করুন — কোনো অ্যাপ ইনস্টল ছাড়াই Chrome/Safari-তে ফাইল আদান-প্রদান হবে।
            </p>
          </section>

          <section className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-100">
                  ব্রাউজার লিংক কপি ও শেয়ার করুন
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  যাদের ফোনে PhoneKhati নেই, তারা নিচের লিংকটি কপি করে ব্রাউজারে খুললেই অ্যাড ছাড়াই আপনার ফাইল ডাউনলোড করতে ও আপনাকে ফাইল পাঠাতে পারবেন।
                </p>
              </div>

              {status.running && status.primaryUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-[#070C14] px-3.5 py-3">
                    <span className="font-mono text-sm text-cyan-300 truncate flex-1 select-all">
                      {status.primaryUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(status.primaryUrl, 'লিংক')}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 cursor-pointer shrink-0"
                    >
                      {copiedUrl === status.primaryUrl ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedUrl === status.primaryUrl ? 'কপিড' : 'কপি'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleShareLinkSheet(status.primaryUrl)}
                      className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-700 hover:border-cyan-500/50 bg-[#070C14] px-4 py-2 text-xs font-semibold text-slate-100 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-cyan-400" />
                      লিংক শেয়ার করুন (WhatsApp / SMS)
                    </button>
                  </div>

                  {status.urls.length > 1 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] text-slate-500">অন্যান্য নেটওয়ার্ক ঠিকানা:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {status.urls
                          .filter((u) => u !== status.primaryUrl)
                          .map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => handleCopyText(u, 'ঠিকানা')}
                              className="font-mono text-[11px] text-slate-300 hover:text-cyan-300 rounded-md border border-slate-800 bg-[#070C14] px-2.5 py-1.5 cursor-pointer"
                            >
                              {u}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-[#070C14] px-4 py-3 text-xs text-slate-400">
                  টিপস: ইন্টারনেট না থাকলেও এই ফোনের <strong className="text-slate-200">হটস্পট</strong> চালু করে অন্য ফোন যুক্ত করলে সর্বোচ্চ গতিতে ফাইল শেয়ার হবে।
                </div>
              )}
            </div>

            {/* Optional Friend App Link Copy */}
            <div className="rounded-xl border border-slate-800/90 bg-[#070C14] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                  বন্ধুকে PhoneKhati APK লিংক পাঠান
                </div>
                <div className="text-[11px] text-slate-500">
                  অ্যাপ থাকলে সরাসরি রাডার দিয়েই ১ ট্যাপে ফাইল শেয়ার করা যায়
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(APK_RELEASE_URL, 'APK ডাউনলোড লিংক')}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/40 px-3 py-1.5 text-[11px] font-medium text-slate-200 cursor-pointer shrink-0"
              >
                {copiedUrl === APK_RELEASE_URL ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                APK লিংক কপি
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Live Transfer Counters */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Upload className="w-3.5 h-3.5 text-cyan-400" />
            পাঠানো হয়েছে
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-slate-50 mt-1">
            {formatBytes(status.bytesSent)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            গ্রহণ করা হয়েছে
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-slate-50 mt-1">
            {formatBytes(status.bytesReceived)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${status.activeTransfers > 0 ? 'animate-spin' : ''}`} />
            সক্রিয় ট্রান্সফার
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-slate-50 mt-1">
            {status.activeTransfers}
          </div>
        </div>
      </div>

      {/* Shared Queue (works across both Radar & QR/Link protocols!) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              পাঠানোর ফাইল ({sharedList.length})
            </h3>
            <p className="text-[11px] text-slate-400">
              একবার ফাইল বাছাই করলেই রাডার এবং QR/লিংক — দুটি প্রোটোকলেই পাঠানো যাবে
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
            className="min-h-[115px] rounded-xl border border-dashed border-slate-700/80 hover:border-cyan-500/50 bg-[#070C14] flex flex-col items-center justify-center gap-2 text-center px-4 cursor-pointer transition-colors"
          >
            <FolderPlus className="w-6 h-6 text-cyan-400" />
            <span className="text-xs font-medium text-slate-200">
              এখানে ট্যাপ করে ছবি, ভিডিও, APK বা ডকুমেন্ট যোগ করুন
            </span>
            <span className="text-[11px] text-slate-500">
              বড় ফাইল সরাসরি স্ট্রিমিংয়ে যায় — ফোনের RAM ভারী হয় না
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
      </section>

      {/* Received Files */}
      <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              প্রাপ্ত ফাইল ({receivedList.length})
            </h3>
            <p className="text-[11px] text-slate-400">
              রাডার বা ব্রাউজার — যেভাবেই আসুক সব ফাইল{' '}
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
            এখনো কোনো ফাইল গ্রহণ করা হয়নি।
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
    </div>
  );
}
