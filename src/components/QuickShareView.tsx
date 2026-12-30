import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Share2,
  FolderOpen,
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
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  Settings,
  CheckCircle2,
  Radio,
  ExternalLink,
} from 'lucide-react';
import {
  InstalledAppInfo,
  SharePeer,
  ShareServerStatus,
  ShareSharedFile,
  addNativeInstalledAppApk,
  clearNativeSharedFiles,
  connectNativeSharePeer,
  fetchNativePeerFiles,
  isRunningInNativeApk,
  listNativeInstalledApps,
  nativeShareText,
  openNativeHotspotSettings,
  openNativeTypedFilePicker,
  openNativeWifiSettings,
  pullNativeFileFromPeer,
  readShareServerStatus,
  removeNativeSharedByPackage,
  removeNativeSharedFile,
  sendNativeFilesToPeer,
  setNativeShareDeviceName,
  startNativeLocalHotspot,
  startNativeShareServer,
  stopNativeLocalHotspot,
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

function fileIcon(mime: string, name: string, kind?: string) {
  if (kind === 'app') return Package;
  if (kind === 'photo') return ImageIcon;
  if (kind === 'video') return Film;
  if (kind === 'audio') return Music;
  const lower = `${mime} ${name}`.toLowerCase();
  if (lower.includes('image') || /\.(jpg|jpeg|png|webp|gif|heic)$/.test(lower)) return ImageIcon;
  if (lower.includes('video') || /\.(mp4|mkv|mov|avi|webm|3gp)$/.test(lower)) return Film;
  if (lower.includes('audio') || /\.(mp3|m4a|wav|aac|flac|ogg)$/.test(lower)) return Music;
  if (lower.includes('android.package') || /\.apk$/.test(lower)) return Package;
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
  hotspot: { active: false, starting: false, ssid: '', password: '', wifiQr: '', error: '' },
  transfer: { active: false, direction: '', label: '', doneFiles: 0, totalFiles: 0, progressPct: 0, error: '' },
  sharedFiles: [],
  receivedFiles: [],
  bytesSent: 0,
  bytesReceived: 0,
  activeTransfers: 0,
};

type ShareStage = 'home' | 'connect_send' | 'connect_receive' | 'studio';
type StudioCategory = 'apps' | 'photos' | 'videos' | 'audio' | 'files' | 'peer_files';

export function QuickShareView() {
  const isNative = isRunningInNativeApk();
  const [stage, setStage] = useState<ShareStage>('home');
  const [category, setCategory] = useState<StudioCategory>('apps');
  const [status, setStatus] = useState<ShareServerStatus>(EMPTY_STATUS);

  const [wifiQrDataUrl, setWifiQrDataUrl] = useState('');
  const [portalQrDataUrl, setPortalQrDataUrl] = useState('');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Connected / Selected Peer
  const [connectedPeer, setConnectedPeer] = useState<SharePeer | null>(null);
  const [peerFiles, setPeerFiles] = useState<ShareSharedFile[]>([]);
  const [loadingPeerFiles, setLoadingPeerFiles] = useState(false);

  // Installed Apps list (APK sharing)
  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [appsLoaded, setAppsLoaded] = useState(false);
  const [appSearch, setAppSearch] = useState('');
  const [showSystemApps, setShowSystemApps] = useState(false);

  // Radar search & IP connect
  const [radarSearch, setRadarSearch] = useState('');
  const [connectingIp, setConnectingIp] = useState(false);

  // Editable device nickname
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  // Web preview fallback selected items
  const [previewFiles, setPreviewFiles] = useState<ShareSharedFile[]>([]);
  const previewInputRef = useRef<HTMLInputElement | null>(null);
  const lastSeenConnectAtRef = useRef<number>(0);

  const syncStatus = useCallback(() => {
    if (!isNative) return;
    const next = readShareServerStatus();
    if (next) {
      setStatus(next);
    }
  }, [isNative]);

  useEffect(() => {
    if (!isNative) return;
    syncStatus();
    const timer = window.setInterval(syncStatus, 1000);
    return () => window.clearInterval(timer);
  }, [isNative, syncStatus]);

  // Auto-advance from waiting screen when a friend connects directly to us!
  useEffect(() => {
    const lp = status.lastConnectedPeer;
    if (!lp || !lp.atMs) return;
    if (lp.atMs <= lastSeenConnectAtRef.current) return;
    lastSeenConnectAtRef.current = lp.atMs;
    if (stage === 'connect_send' || stage === 'connect_receive') {
      const peerObj: SharePeer = {
        deviceId: lp.deviceId,
        deviceName: lp.deviceName,
        model: '',
        code: lp.code,
        ip: lp.ip,
        port: 8787,
        url: lp.url,
        sharedCount: 0,
        lastSeenMs: lp.atMs,
        source: 'direct',
      };
      setConnectedPeer(peerObj);
      setStage('studio');
      setCategory('apps');
      showToast(`${lp.deviceName} যুক্ত হয়েছে! এখন ফাইল বা অ্যাপ বাছাই করে পাঠান`);
    }
  }, [status.lastConnectedPeer, stage]);

  // Generate Wi-Fi Hotspot QR (so friend joins offline hotspot automatically!)
  useEffect(() => {
    let active = true;
    const wifiQr = status.hotspot?.active && status.hotspot?.wifiQr ? status.hotspot.wifiQr : '';
    if (!wifiQr) {
      setWifiQrDataUrl('');
      return;
    }
    QRCode.toDataURL(wifiQr, {
      width: 220,
      margin: 2,
      color: { dark: '#030B16', light: '#F8FAFC' },
      errorCorrectionLevel: 'M',
    })
      .then((u) => {
        if (active) setWifiQrDataUrl(u);
      })
      .catch(() => {
        if (active) setWifiQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [status.hotspot?.active, status.hotspot?.wifiQr]);

  // Generate Browser Portal QR (no-app-needed transfer)
  useEffect(() => {
    let active = true;
    const targetUrl = status.running && status.primaryUrl ? status.primaryUrl : '';
    if (!targetUrl) {
      setPortalQrDataUrl('');
      return;
    }
    QRCode.toDataURL(targetUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#030B16', light: '#F8FAFC' },
      errorCorrectionLevel: 'M',
    })
      .then((u) => {
        if (active) setPortalQrDataUrl(u);
      })
      .catch(() => {
        if (active) setPortalQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [status.running, status.primaryUrl]);

  // Load installed apps natively when entering Studio -> Apps tab
  useEffect(() => {
    if (stage !== 'studio' || category !== 'apps' || appsLoaded) return;
    if (!isNative) {
      setInstalledApps([
        {
          packageName: 'com.phonekhati.app',
          appName: 'ফোন খাঁটি (PhoneKhati)',
          versionName: '1.0',
          sizeBytes: 5_400_000,
          isSelf: true,
          isSystem: false,
        },
      ]);
      setAppsLoaded(true);
      return;
    }
    const list = listNativeInstalledApps();
    setInstalledApps(list);
    setAppsLoaded(true);
  }, [stage, category, appsLoaded, isNative]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const peers = status.peers || [];
  const filteredPeers = useMemo(() => {
    const q = radarSearch.trim().toLowerCase();
    if (!q) return peers;
    return peers.filter(
      (p) =>
        p.deviceName.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        `pk-${p.code}`.toLowerCase().includes(q) ||
        p.code.includes(q) ||
        p.ip.includes(q),
    );
  }, [peers, radarSearch]);

  const sharedList = isNative ? status.sharedFiles : previewFiles;
  const totalSelectedBytes = useMemo(
    () => sharedList.reduce((acc, f) => acc + (f.sizeBytes > 0 ? f.sizeBytes : 0), 0),
    [sharedList],
  );
  const selectedPackageSet = useMemo(
    () => new Set(sharedList.filter((f) => f.packageName).map((f) => f.packageName!)),
    [sharedList],
  );

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return installedApps.filter((a) => {
      if (!showSystemApps && a.isSystem && !a.isSelf) return false;
      if (!q) return true;
      return a.appName.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q);
    });
  }, [installedApps, appSearch, showSystemApps]);

  const handleCopy = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
      showToast(`${label} কপি হয়েছে`);
      window.setTimeout(() => setCopiedText((c) => (c === text ? null : c)), 1800);
    } catch {
      showToast('কপি করা যায়নি');
    }
  };

  const handleStartSendMode = () => {
    setStage('connect_send');
    setConnectedPeer(null);
    if (!isNative) {
      showToast('অফলাইন অটো-হটস্পট ও সার্ভার PhoneKhati Android APK-তে সরাসরি চালু হয়।');
      return;
    }
    startNativeShareServer();
    startNativeLocalHotspot();
    showToast('অফলাইন হটস্পট চালু হচ্ছে — রাউটার বা ইন্টারনেট লাগবে না');
    window.setTimeout(syncStatus, 400);
  };

  const handleStartReceiveMode = () => {
    setStage('connect_receive');
    setConnectedPeer(null);
    if (!isNative) {
      showToast('আসল রাডার স্ক্যান PhoneKhati Android APK-তে কাজ করে।');
      return;
    }
    startNativeShareServer();
    triggerNativeRadarScan();
    showToast('কাছাকাছি থাকা PhoneKhati হটস্পট/ডিভাইস খোঁজা হচ্ছে...');
    window.setTimeout(syncStatus, 400);
  };

  const handleDisconnectAndHome = () => {
    setConnectedPeer(null);
    setPeerFiles([]);
    setStage('home');
    if (isNative) {
      stopNativeLocalHotspot();
      stopNativeShareServer();
      window.setTimeout(syncStatus, 250);
    }
  };

  const handleConnectPeer = (peer: SharePeer, openPeerFilesFirst: boolean) => {
    setConnectedPeer(peer);
    if (isNative && !peer.url.includes('localhost')) {
      // Trigger handshake notification on friend's phone
      connectNativeSharePeer(peer.url);
    }
    setStage('studio');
    if (openPeerFilesFirst) {
      setCategory('peer_files');
      handleLoadPeerFiles(peer);
    } else {
      setCategory('apps');
    }
    showToast(`${peer.deviceName}-এর সাথে যুক্ত হয়েছে!`);
  };

  const handleDirectIpConnect = () => {
    const raw = radarSearch.trim();
    if (!raw) return;
    if (!isNative) {
      showToast('IP সংযোগ PhoneKhati Android APK-তে কাজ করে।');
      return;
    }
    setConnectingIp(true);
    try {
      startNativeShareServer();
      const res = connectNativeSharePeer(raw);
      syncStatus();
      if (res.ok && res.url) {
        const latest = readShareServerStatus();
        const foundPeer = latest?.peers?.find((p) => p.url === res.url) || {
          deviceId: res.url,
          deviceName: raw,
          model: '',
          code: '----',
          ip: raw.replace(/^https?:\/\//i, '').split(':')[0],
          port: 8787,
          url: res.url,
          sharedCount: 0,
          lastSeenMs: Date.now(),
          source: 'manual',
        };
        handleConnectPeer(foundPeer, stage === 'connect_receive');
      } else {
        showToast(res.error || 'এই ঠিকানায় PhoneKhati পাওয়া যায়নি');
      }
    } finally {
      setConnectingIp(false);
    }
  };

  const handleLoadPeerFiles = (peer: SharePeer) => {
    if (!isNative) return;
    setLoadingPeerFiles(true);
    try {
      const res = fetchNativePeerFiles(peer.url);
      setPeerFiles(res.sharedFiles || []);
    } finally {
      setLoadingPeerFiles(false);
    }
  };

  const handleToggleAppApk = (app: InstalledAppInfo) => {
    const selected = selectedPackageSet.has(app.packageName);
    if (!isNative) {
      if (selected) {
        setPreviewFiles((prev) => prev.filter((f) => f.packageName !== app.packageName));
      } else {
        setPreviewFiles((prev) => [
          {
            id: Date.now(),
            name: `${app.appName}_v${app.versionName}.apk`,
            sizeBytes: app.sizeBytes,
            mime: 'application/vnd.android.package-archive',
            kind: 'app',
            packageName: app.packageName,
          },
          ...prev,
        ]);
      }
      return;
    }
    if (selected) {
      removeNativeSharedByPackage(app.packageName);
    } else {
      const ok = addNativeInstalledAppApk(app.packageName);
      if (!ok) showToast('এই অ্যাপটির APK এক্সেস করা যায়নি');
    }
    syncStatus();
  };

  const handlePickCategoryMedia = (mime: string) => {
    if (isNative) {
      openNativeTypedFilePicker(mime);
      window.setTimeout(syncStatus, 900);
      return;
    }
    if (previewInputRef.current) {
      previewInputRef.current.accept = mime === '*/*' ? '' : mime;
      previewInputRef.current.click();
    }
  };

  const handlePreviewInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const added: ShareSharedFile[] = Array.from(list).map((file, idx) => ({
      id: Date.now() + idx,
      name: file.name,
      sizeBytes: file.size,
      mime: file.type || 'application/octet-stream',
    }));
    setPreviewFiles((prev) => [...added, ...prev].slice(0, 50));
    e.target.value = '';
  };

  const handleSendNow = () => {
    if (sharedList.length === 0) {
      showToast('প্রথমে অন্তত ১টি অ্যাপ, ছবি, ভিডিও বা ফাইল সিলেক্ট করুন');
      return;
    }
    if (connectedPeer && isNative) {
      const ok = sendNativeFilesToPeer(connectedPeer.url);
      if (ok) {
        showToast(`${connectedPeer.deviceName}-এ ${sharedList.length}টি আইটেম পাঠানো হচ্ছে!`);
        window.setTimeout(syncStatus, 250);
      }
      return;
    }
    // No direct peer yet -> guide back to Connect QR / Hotspot view so receiver downloads immediately
    setStage('connect_send');
    showToast(`${sharedList.length}টি ফাইল প্রস্তুত! অন্য ফোন QR স্ক্যান করলেই ডাউনলোড হবে`);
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
  };

  const handleSharePortalLink = (url: string) => {
    const text = `ফোন খাঁটি দ্রুত শেয়ার লিংক:\n${url}\n\nএই হটস্পটে যুক্ত হয়ে ব্রাউজারে লিংকটি খুললেই অ্যাড ছাড়াই সব ফাইল ও APK ডাউনলোড হবে।`;
    if (isNative && nativeShareText('ফোন খাঁটি দ্রুত শেয়ার', text)) return;
    handleCopy(text, 'শেয়ার মেসেজ');
  };

  const transfer = status.transfer;
  const hotspot = status.hotspot;
  const queryIsIp = looksLikeIpOrUrl(radarSearch);

  const categoryItemsForTab = useMemo(() => {
    if (category === 'photos') return sharedList.filter((f) => f.kind === 'photo' || f.mime.startsWith('image/'));
    if (category === 'videos') return sharedList.filter((f) => f.kind === 'video' || f.mime.startsWith('video/'));
    if (category === 'audio') return sharedList.filter((f) => f.kind === 'audio' || f.mime.startsWith('audio/'));
    if (category === 'files') return sharedList.filter((f) => !['photo', 'video', 'audio', 'app'].includes(f.kind || ''));
    return [];
  }, [category, sharedList]);

  const receivedList = status.receivedFiles || [];

  return (
    <div className="space-y-5">
      <input
        ref={previewInputRef}
        type="file"
        multiple
        onChange={handlePreviewInput}
        className="hidden"
      />

      {/* Compact Identity Header */}
      <div className="rounded-2xl border border-slate-800 bg-[#0C121B] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {stage !== 'home' && (
            <button
              type="button"
              onClick={() => (stage === 'studio' ? setStage('connect_send') : handleDisconnectAndHome())}
              aria-label="পিছনে যান"
              className="w-9 h-9 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-[#070C14] flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-50 flex items-center gap-1.5">
                <Share2 className="w-4.5 h-4.5 text-cyan-400 shrink-0" />
                দ্রুত শেয়ার
              </h2>
              <span className="font-mono text-[11px] font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded px-1.5 py-0.5">
                PK-{status.radarCode || '----'}
              </span>
              {editingName ? (
                <span className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={draftName}
                    maxLength={28}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                    className="w-28 rounded border border-cyan-500/50 bg-[#070C14] px-2 py-0.5 text-xs text-slate-100 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="rounded bg-cyan-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 cursor-pointer"
                  >
                    সেভ
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(status.deviceName || 'আমার ফোন');
                    setEditingName(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-300 cursor-pointer"
                >
                  <span className="truncate max-w-[120px]">{status.deviceName || 'আমার ফোন'}</span>
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>১০০% অ্যাড-মুক্ত · অফলাইন হটস্পট · রাউটার বা ইন্টারনেট লাগবে না</span>
            </div>
          </div>
        </div>

        {stage !== 'home' && (
          <button
            type="button"
            onClick={handleDisconnectAndHome}
            className="min-h-[36px] rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 cursor-pointer whitespace-nowrap"
          >
            বন্ধ করুন
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-medium text-cyan-200">
          {feedback}
        </div>
      )}

      {/* Live Direct Transfer Progress */}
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

      {/* ==================== STAGE 1: CLEAN SHAREIT HOME ==================== */}
      {stage === 'home' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={handleStartSendMode}
              className="group rounded-2xl border border-cyan-500/40 bg-gradient-to-br from-[#0D1E2B] to-[#0A131E] hover:border-cyan-400 p-7 sm:p-8 flex flex-col items-center justify-center text-center gap-3.5 cursor-pointer transition-all"
            >
              <div className="w-16 h-16 rounded-2xl bg-cyan-500 text-slate-950 flex items-center justify-center shadow-[0_0_28px_rgba(34,211,238,0.28)] group-hover:scale-105 transition-transform">
                <ArrowUpRight className="w-9 h-9 stroke-[2.5]" />
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-bold text-slate-50">পাঠান (Send)</div>
                <p className="text-xs text-slate-400 max-w-[240px] leading-relaxed">
                  নিজে থেকেই অফলাইন হটস্পট চালু হবে — কানেক্ট হওয়ার পর অ্যাপ (APK), ছবি, ভিডিও সব বাছাই করবেন
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={handleStartReceiveMode}
              className="group rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-[#0B1F1D] to-[#0A1318] hover:border-emerald-400 p-7 sm:p-8 flex flex-col items-center justify-center text-center gap-3.5 cursor-pointer transition-all"
            >
              <div className="w-16 h-16 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shadow-[0_0_28px_rgba(16,185,129,0.28)] group-hover:scale-105 transition-transform">
                <ArrowDownLeft className="w-9 h-9 stroke-[2.5]" />
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-bold text-slate-50">গ্রহণ করুন (Receive)</div>
                <p className="text-xs text-slate-400 max-w-[240px] leading-relaxed">
                  রাডার ঘুরে কাছাকাছি প্রেরক ফোন খুঁজে বের করবে এবং ১ ট্যাপেই যুক্ত হয়ে ফাইল নামবে
                </p>
              </div>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-3.5 text-center">
              <div className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                পাঠানো
              </div>
              <div className="font-mono text-base sm:text-lg font-bold text-slate-50 mt-0.5">
                {formatBytes(status.bytesSent)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-3.5 text-center">
              <div className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                গ্রহণ
              </div>
              <div className="font-mono text-base sm:text-lg font-bold text-slate-50 mt-0.5">
                {formatBytes(status.bytesReceived)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-3.5 text-center">
              <div className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Radio className="w-3.5 h-3.5 text-amber-400" />
                প্রাপ্ত ফাইল
              </div>
              <div className="font-mono text-base sm:text-lg font-bold text-slate-50 mt-0.5">
                {receivedList.length}
              </div>
            </div>
          </div>

          {/* 3-Step Visual Hint */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1">
              <div className="text-xs font-semibold text-cyan-300">১. সরাসরি হটস্পট (কোনো Wi-Fi নয়)</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                “পাঠান” চাপলেই ফোন নিজে অফলাইন হটস্পট তৈরি করবে — কোনো রাউটার বা মোবাইল ডেটা লাগবে না।
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1">
              <div className="text-xs font-semibold text-emerald-300">২. আগে কানেক্ট, তারপর বাছাই</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                বন্ধু যুক্ত হওয়ার পর ইনস্টল থাকা যেকোনো অ্যাপ (APK), ছবি, ভিডিও, অডিও ও ফাইল বাছাই করে পাঠাবেন।
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4 space-y-1">
              <div className="text-xs font-semibold text-amber-300">৩. অ্যাপ না থাকলেও চলবে</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                অন্য ফোনে PhoneKhati না থাকলে QR কোড স্ক্যান বা লিংক কপি করলেই ব্রাউজারে ফাইল যাবে।
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== STAGE 2A: CONNECT SEND (AUTO HOTSPOT + QR + RADAR) ==================== */}
      {stage === 'connect_send' && (
        <div className="space-y-5">
          {/* Auto-Hotspot Status Box */}
          <section className="rounded-2xl border border-cyan-500/35 bg-[#0B141D] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center shrink-0">
                  <Radio className={`w-5 h-5 text-cyan-400 ${hotspot?.active || hotspot?.starting ? 'animate-pulse' : ''}`} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-50">
                    {hotspot?.active
                      ? 'অফলাইন হটস্পট চালু আছে!'
                      : hotspot?.starting
                        ? 'অফলাইন হটস্পট চালু হচ্ছে...'
                        : 'অফলাইন হটস্পট প্রস্তুত করুন'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {hotspot?.active
                      ? 'অন্য ফোনটি নিচের Wi-Fi QR স্ক্যান করে বা পাসওয়ার্ড দিয়ে যুক্ত হোক'
                      : hotspot?.error || 'কোনো রাউটার বা ইন্টারনেট লাগবে না — সরাসরি ফোন-টু-ফোন সংযোগ'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!hotspot?.active && isNative && (
                  <button
                    type="button"
                    onClick={() => startNativeLocalHotspot()}
                    className="min-h-[38px] rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 cursor-pointer whitespace-nowrap"
                  >
                    হটস্পট চালু
                  </button>
                )}
                {isNative && (
                  <button
                    type="button"
                    onClick={() => openNativeHotspotSettings()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/40 px-3 py-1.5 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    হটস্পট সেটিংস
                  </button>
                )}
              </div>
            </div>

            {hotspot?.active && hotspot.ssid && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-2 border-t border-slate-800/80">
                <div className="md:col-span-4 flex justify-center">
                  {wifiQrDataUrl && (
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <img
                        src={wifiQrDataUrl}
                        alt="হটস্পট Wi-Fi QR কোড"
                        className="w-40 h-40 object-contain"
                      />
                    </div>
                  )}
                </div>
                <div className="md:col-span-8 space-y-2.5">
                  <div className="text-xs font-semibold text-cyan-300">
                    ধাপ ১: অন্য ফোন এই হটস্পটে যুক্ত হোক (Wi-Fi QR স্ক্যান করুন অথবা পাসওয়ার্ড দিন)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-slate-800 bg-[#070C14] px-3.5 py-2.5">
                      <div className="text-[10px] text-slate-500">হটস্পট নাম (SSID)</div>
                      <div className="font-mono text-sm font-bold text-slate-100 truncate">
                        {hotspot.ssid}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#070C14] px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-500">পাসওয়ার্ড</div>
                        <div className="font-mono text-sm font-bold text-emerald-300 truncate select-all">
                          {hotspot.password || 'নেই'}
                        </div>
                      </div>
                      {hotspot.password && (
                        <button
                          type="button"
                          onClick={() => handleCopy(hotspot.password, 'পাসওয়ার্ড')}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Dual Connect Grid: Radar Peers (App) + QR/Copy-Link (No App) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Radar waiting for PhoneKhati receivers */}
            <section className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Radar className="w-4 h-4 text-emerald-400 animate-pulse" />
                  PhoneKhati অ্যাপ যুক্ত করুন ({peers.length})
                </div>
                <button
                  type="button"
                  onClick={() => isNative && triggerNativeRadarScan()}
                  className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${status.scanningRadar ? 'animate-spin' : ''}`} />
                  স্ক্যান
                </button>
              </div>

              {peers.length === 0 ? (
                <div className="flex-1 min-h-[140px] rounded-xl border border-dashed border-slate-700 bg-[#070C14] flex flex-col items-center justify-center text-center p-4 gap-2">
                  <Wifi className="w-7 h-7 text-slate-600 animate-pulse" />
                  <div className="text-xs text-slate-300 font-medium">রিসিভার ফোনের অপেক্ষা করা হচ্ছে...</div>
                  <div className="text-[11px] text-slate-500">
                    বন্ধু হটস্পটে যুক্ত হয়ে PhoneKhati-তে “গ্রহণ করুন” চাপলেই এখানে ভেসে উঠবে
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {peers.map((p) => (
                    <button
                      key={p.deviceId}
                      type="button"
                      onClick={() => handleConnectPeer(p, false)}
                      className="w-full rounded-xl border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Smartphone className="w-5 h-5 text-emerald-300 shrink-0" />
                        <div className="text-left min-w-0">
                          <div className="text-sm font-bold text-slate-50 truncate">{p.deviceName}</div>
                          <div className="font-mono text-[11px] text-emerald-300">PK-{p.code} · {p.ip}</div>
                        </div>
                      </div>
                      <span className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 shrink-0">
                        যুক্ত হয়ে পাঠান
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Browser QR & Copy Link (No-App receiver) */}
            <section className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col gap-3">
              <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-cyan-400" />
                অ্যাপ ছাড়াই ফাইল নিতে (QR / লিংক কপি)
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                {status.running && portalQrDataUrl ? (
                  <div className="rounded-xl bg-slate-50 p-2 shrink-0">
                    <img src={portalQrDataUrl} alt="ডাউনলোড QR" className="w-32 h-32 object-contain" />
                  </div>
                ) : (
                  <div className="w-32 h-32 rounded-xl border border-dashed border-slate-700 bg-[#070C14] flex items-center justify-center text-[11px] text-slate-500 text-center p-2 shrink-0">
                    APK-তে QR তৈরি হবে
                  </div>
                )}

                <div className="flex-1 w-full space-y-2.5">
                  <div className="text-[11px] text-slate-400 leading-relaxed">
                    অন্য ফোনে PhoneKhati না থাকলে হটস্পটে যুক্ত হয়ে এই QR স্ক্যান করুক বা লিংক কপি করে ব্রাউজারে খুলুক:
                  </div>
                  {status.primaryUrl && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070C14] px-2.5 py-2">
                      <span className="font-mono text-xs text-cyan-300 truncate flex-1 select-all">
                        {status.primaryUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(status.primaryUrl, 'লিংক')}
                        className="rounded bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 cursor-pointer shrink-0"
                      >
                        {copiedText === status.primaryUrl ? 'কপিড' : 'কপি'}
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {status.primaryUrl && (
                      <button
                        type="button"
                        onClick={() => handleSharePortalLink(status.primaryUrl)}
                        className="rounded-lg border border-slate-700 hover:border-cyan-500/40 px-2.5 py-1.5 text-[11px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Share2 className="w-3 h-3 text-cyan-400" />
                        লিংক শেয়ার
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(APK_RELEASE_URL, 'APK লিংক')}
                      className="rounded-lg border border-slate-700 hover:border-cyan-500/40 px-2.5 py-1.5 text-[11px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3 text-emerald-400" />
                      APK লিংক কপি
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Explicit Next Step: Connect done -> Choose Apps/Files/Everything! */}
          <button
            type="button"
            onClick={() => {
              setStage('studio');
              setCategory('apps');
            }}
            className="w-full min-h-[52px] rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-5 h-5" />
            এখন অ্যাপ (APK), ছবি, ভিডিও ও ফাইল বাছাই করুন →
          </button>
        </div>
      )}

      {/* ==================== STAGE 2B: CONNECT RECEIVE (SPINNING RADAR) ==================== */}
      {stage === 'connect_receive' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Spinning Sonar Radar */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Radar className="w-4 h-4 text-emerald-400 animate-pulse" />
                রাডার স্ক্যানার
              </div>
              <button
                type="button"
                onClick={() => {
                  if (isNative) {
                    startNativeShareServer();
                    triggerNativeRadarScan();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${status.scanningRadar ? 'animate-spin' : ''}`} />
                আবার স্ক্যান
              </button>
            </div>

            <div className="flex justify-center py-2">
              <div className="relative w-[228px] h-[228px] sm:w-[244px] sm:h-[244px]">
                <svg viewBox="0 0 220 220" className="w-full h-full">
                  <defs>
                    <radialGradient id="pkRecSonar" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="rgba(16,185,129,0.16)" />
                      <stop offset="100%" stopColor="rgba(6,10,16,0.9)" />
                    </radialGradient>
                    <linearGradient id="pkRecWedge" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="rgba(16,185,129,0)" />
                      <stop offset="100%" stopColor="rgba(16,185,129,0.45)" />
                    </linearGradient>
                  </defs>
                  <circle cx="110" cy="110" r="102" fill="url(#pkRecSonar)" stroke="rgba(30,41,59,0.9)" />
                  <circle cx="110" cy="110" r="78" fill="none" stroke="rgba(16,185,129,0.2)" strokeDasharray="3 4" />
                  <circle cx="110" cy="110" r="54" fill="none" stroke="rgba(16,185,129,0.24)" />
                  <circle cx="110" cy="110" r="30" fill="none" stroke="rgba(16,185,129,0.3)" />
                  <line x1="8" y1="110" x2="212" y2="110" stroke="rgba(51,65,85,0.4)" />
                  <line x1="110" y1="8" x2="110" y2="212" stroke="rgba(51,65,85,0.4)" />
                  <g>
                    <path d="M110,110 L110,10 A100,100 0 0,1 180,39 Z" fill="url(#pkRecWedge)" />
                    <line x1="110" y1="110" x2="110" y2="10" stroke="rgba(16,185,129,0.9)" strokeWidth="1.5" />
                    <animateTransform
                      attributeName="transform"
                      type="rotate"
                      from="0 110 110"
                      to="360 110 110"
                      dur={status.scanningRadar ? '2s' : '3.6s'}
                      repeatCount="indefinite"
                    />
                  </g>
                  <circle cx="110" cy="110" r="16" fill="#0C121B" stroke="#10B981" strokeWidth="2" />
                  <text x="110" y="114" textAnchor="middle" fill="#E2E8F0" fontSize="8.5" fontFamily="monospace" fontWeight="700">
                    আমি
                  </text>
                </svg>

                {filteredPeers.map((peer, idx) => {
                  const pos = deterministicNodePosition(peer, idx, filteredPeers.length);
                  return (
                    <button
                      key={peer.deviceId}
                      type="button"
                      onClick={() => handleConnectPeer(peer, true)}
                      style={{ left: `${(pos.x / 220) * 100}%`, top: `${(pos.y / 220) * 100}%` }}
                      className="-translate-x-1/2 -translate-y-1/2 absolute flex flex-col items-center gap-0.5 cursor-pointer group"
                    >
                      <span className="w-10 h-10 rounded-full bg-emerald-500 text-slate-950 border-2 border-emerald-200 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                        <Smartphone className="w-4.5 h-4.5" />
                      </span>
                      <span className="max-w-[82px] truncate rounded bg-[#060A10]/95 border border-emerald-500/50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">
                        {peer.deviceName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {isNative && (
              <button
                type="button"
                onClick={() => openNativeWifiSettings()}
                className="min-h-[42px] w-full rounded-xl border border-slate-700 hover:border-emerald-500/50 bg-[#070C14] text-xs font-semibold text-slate-100 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Wifi className="w-4 h-4 text-emerald-400" />
                প্রেরকের হটস্পটে যুক্ত হতে Wi-Fi সেটিংস খুলুন
              </button>
            )}
          </section>

          {/* Search & Found Devices List */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0C121B] p-5 flex flex-col gap-4">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-100">
                প্রেরক ডিভাইস খুঁজুন ({filteredPeers.length})
              </h3>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={radarSearch}
                    onChange={(e) => setRadarSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && queryIsIp && handleDirectIpConnect()}
                    placeholder="নাম, PK-আইডি বা IP লিখুন"
                    className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#070C14] pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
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

            {filteredPeers.length === 0 ? (
              <div className="flex-1 min-h-[160px] rounded-xl border border-dashed border-slate-700 bg-[#070C14] flex flex-col items-center justify-center text-center px-5 py-6 gap-2">
                <Smartphone className="w-7 h-7 text-slate-600" />
                <div className="text-xs font-semibold text-slate-200">
                  আগে প্রেরকের হটস্পটে যুক্ত হোন
                </div>
                <p className="text-[11px] text-slate-400 max-w-sm leading-relaxed">
                  প্রেরক ফোনে “পাঠান” চাপলে একটি অফলাইন হটস্পট ও QR কোড আসবে। সেখানে যুক্ত হয়ে এখানে এলেই রাডারে ফোনটি ভেসে উঠবে এবং ফাইল আসা শুরু হবে।
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredPeers.map((peer) => (
                  <button
                    key={peer.deviceId}
                    type="button"
                    onClick={() => handleConnectPeer(peer, true)}
                    className="w-full rounded-xl border border-emerald-500/45 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Smartphone className="w-5 h-5 text-emerald-300 shrink-0" />
                      <div className="text-left min-w-0">
                        <div className="text-sm font-bold text-slate-50 truncate">{peer.deviceName}</div>
                        <div className="font-mono text-[11px] text-emerald-300">
                          PK-{peer.code} · {peer.ip}
                          {peer.sharedCount > 0 ? ` · ${peer.sharedCount}টি ফাইল` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 shrink-0">
                      যুক্ত হোন
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Received Files directly visible on Receive screen */}
            {receivedList.length > 0 && (
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-emerald-300">
                  প্রাপ্ত ফাইল (Downloads/PhoneKhati/):
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {receivedList.map((rf, idx) => (
                    <div
                      key={`${rf.name}-${idx}`}
                      className="rounded-lg border border-slate-800 bg-[#070C14] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-100 truncate">{rf.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {formatBytes(rf.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== STAGE 3: CONNECTED FILE & APK PICKER STUDIO ==================== */}
      {stage === 'studio' && (
        <div className="space-y-4">
          {/* Connected Peer Status Bar */}
          <div className="rounded-2xl border border-emerald-500/40 bg-[#081718] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-50 truncate">
                  {connectedPeer
                    ? `যুক্ত: ${connectedPeer.deviceName} (PK-${connectedPeer.code})`
                    : 'QR / হটস্পট শেয়ার মোড সক্রিয়'}
                </div>
                <div className="text-[11px] text-emerald-300/90">
                  {connectedPeer
                    ? 'যেকোনো অ্যাপ (APK), ছবি, ভিডিও, অডিও বা ফাইল বাছাই করে নিচের “পাঠান” চাপুন'
                    : 'যা যা বাছাই করবেন সব QR / লিংকে সাথে সাথে ডাউনলোডের জন্য চলে যাবে'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStage('connect_send')}
              className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 underline cursor-pointer shrink-0"
            >
              QR ও হটস্পট দেখুন
            </button>
          </div>

          {/* SHAREit-Style Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'apps' as StudioCategory, label: 'অ্যাপস (APK)', icon: Package },
              { id: 'photos' as StudioCategory, label: 'ছবি', icon: ImageIcon },
              { id: 'videos' as StudioCategory, label: 'ভিডিও', icon: Film },
              { id: 'audio' as StudioCategory, label: 'অডিও', icon: Music },
              { id: 'files' as StudioCategory, label: 'সব ফাইল', icon: FolderOpen },
              ...(connectedPeer
                ? [{ id: 'peer_files' as StudioCategory, label: 'তাদের ফাইল', icon: Download }]
                : []),
            ].map((t) => {
              const Icon = t.icon;
              const active = category === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setCategory(t.id);
                    if (t.id === 'peer_files' && connectedPeer) {
                      handleLoadPeerFiles(connectedPeer);
                    }
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                    active
                      ? 'bg-cyan-500 text-slate-950'
                      : 'border border-slate-800 bg-[#0C121B] text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Category Content Panel */}
          <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-4 sm:p-5 space-y-4">
            {/* APPS (APK) TAB */}
            {category === 'apps' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={appSearch}
                      onChange={(e) => setAppSearch(e.target.value)}
                      placeholder="অ্যাপ খুঁজুন (যেমন PhoneKhati, WhatsApp)..."
                      className="w-full min-h-[40px] rounded-xl border border-slate-700 bg-[#070C14] pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSystemApps((s) => !s)}
                    className={`min-h-[40px] rounded-xl border px-3 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                      showSystemApps
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-700 bg-[#070C14] text-slate-400'
                    }`}
                  >
                    {showSystemApps ? 'সিস্টেমসহ দেখানো হচ্ছে' : 'সিস্টেম অ্যাপ দেখুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePickCategoryMedia('application/vnd.android.package-archive')}
                    className="min-h-[40px] rounded-xl border border-slate-700 hover:border-cyan-500/40 bg-[#070C14] px-3 text-[11px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    স্টোরেজ থেকে .APK
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {filteredApps.map((app) => {
                    const checked = selectedPackageSet.has(app.packageName);
                    return (
                      <button
                        key={app.packageName}
                        type="button"
                        onClick={() => handleToggleAppApk(app)}
                        className={`rounded-xl border p-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                          checked
                            ? 'border-cyan-400 bg-cyan-500/15'
                            : 'border-slate-800 bg-[#070C14] hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              app.isSelf
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-[#0C1824] border border-slate-700 text-cyan-400'
                            }`}
                          >
                            <Package className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100 truncate">
                              {app.appName}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400 truncate">
                              v{app.versionName || '1.0'} · {formatBytes(app.sizeBytes)}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                              : 'border-slate-600 bg-transparent'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PHOTOS / VIDEOS / AUDIO / ALL FILES TABS */}
            {(category === 'photos' || category === 'videos' || category === 'audio' || category === 'files') && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() =>
                    handlePickCategoryMedia(
                      category === 'photos'
                        ? 'image/*'
                        : category === 'videos'
                          ? 'video/*'
                          : category === 'audio'
                            ? 'audio/*'
                            : '*/*',
                    )
                  }
                  className="w-full min-h-[118px] rounded-2xl border border-dashed border-cyan-500/50 hover:border-cyan-400 bg-[#070C14] flex flex-col items-center justify-center gap-2 text-center px-4 cursor-pointer transition-colors"
                >
                  {category === 'photos' && <ImageIcon className="w-7 h-7 text-cyan-400" />}
                  {category === 'videos' && <Film className="w-7 h-7 text-cyan-400" />}
                  {category === 'audio' && <Music className="w-7 h-7 text-cyan-400" />}
                  {category === 'files' && <FolderOpen className="w-7 h-7 text-cyan-400" />}
                  <span className="text-sm font-bold text-slate-100">
                    {category === 'photos' && 'গ্যালারি থেকে একসাথে একাধিক ছবি বাছাই করুন'}
                    {category === 'videos' && 'ফোন থেকে একসাথে একাধিক ভিডিও বাছাই করুন'}
                    {category === 'audio' && 'গান, ভয়েস বা অডিও ফাইল বাছাই করুন'}
                    {category === 'files' && 'PDF, ZIP, ডকুমেন্ট বা যেকোনো ফাইল বাছাই করুন'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    একবারে যত খুশি ফাইল নির্বাচন করে পাঠানো যাবে — কোনো সাইজ লিমিট নেই
                  </span>
                </button>

                {categoryItemsForTab.length > 0 && (
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#070C14]">
                    {categoryItemsForTab.map((f) => {
                      const Icon = fileIcon(f.mime, f.name, f.kind);
                      return (
                        <div key={f.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className="w-4 h-4 text-cyan-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-100 truncate">{f.name}</div>
                              <div className="font-mono text-[10px] text-slate-500">{formatBytes(f.sizeBytes)}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (isNative) {
                                removeNativeSharedFile(f.id);
                                syncStatus();
                              } else {
                                setPreviewFiles((prev) => prev.filter((item) => item.id !== f.id));
                              }
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* PEER FILES TAB (Pull directly from connected PhoneKhati peer) */}
            {category === 'peer_files' && connectedPeer && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    {connectedPeer.deviceName}-এর শেয়ার করা ফাইল ও APK
                  </span>
                  <button
                    type="button"
                    onClick={() => handleLoadPeerFiles(connectedPeer)}
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingPeerFiles ? 'animate-spin' : ''}`} />
                    রিফ্রেশ
                  </button>
                </div>
                {peerFiles.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-[#070C14] py-8 text-center text-xs text-slate-500">
                    অন্য ফোন থেকে এখনো কোনো ফাইল বা APK বাছাই করা হয়নি।
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#070C14]">
                    {peerFiles.map((pf) => {
                      const Icon = fileIcon(pf.mime, pf.name, pf.kind);
                      return (
                        <div key={pf.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className="w-4 h-4 text-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-100 truncate">{pf.name}</div>
                              <div className="font-mono text-[10px] text-slate-500">{formatBytes(pf.sizeBytes)}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => pullNativeFileFromPeer(connectedPeer.url, pf.id, pf.name)}
                            className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 cursor-pointer shrink-0"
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
          </section>

          {/* Bottom Send Queue Action Bar */}
          <div className="rounded-2xl border border-cyan-500/40 bg-[#0A131E] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-50">
                নির্বাচিত: {sharedList.length}টি আইটেম ·{' '}
                <span className="font-mono text-cyan-300">{formatBytes(totalSelectedBytes)}</span>
              </div>
              <div className="text-[11px] text-slate-400">
                অ্যাপ (APK), ছবি, ভিডিও ও ফাইল সব একসাথে যাবে
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {sharedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (isNative) {
                      clearNativeSharedFiles();
                      syncStatus();
                    } else {
                      setPreviewFiles([]);
                    }
                  }}
                  className="min-h-[42px] rounded-xl border border-slate-700 hover:border-rose-500/40 px-3 text-xs text-slate-300 cursor-pointer"
                >
                  মুছুন
                </button>
              )}
              <button
                type="button"
                onClick={handleSendNow}
                disabled={Boolean(transfer?.active)}
                className="min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 px-5 text-sm font-bold text-slate-950 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                {connectedPeer ? `পাঠান (${sharedList.length})` : `প্রস্তুত রাখুন (${sharedList.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
