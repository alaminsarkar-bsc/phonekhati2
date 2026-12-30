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
  Camera,
  ShieldCheck,
} from 'lucide-react';
import {
  InstalledAppInfo,
  ShareCompletedBatch,
  SharePeer,
  ShareServerStatus,
  ShareSharedFile,
  addNativeInstalledAppApk,
  clearNativeSharedFiles,
  connectNativeSharePeer,
  connectNativeToHotspotAndSend,
  disconnectNativeJoinedHotspot,
  fetchNativePeerFiles,
  getNativeMissingPermissionsCount,
  isRunningInNativeApk,
  listNativeInstalledApps,
  nativeShareText,
  openNativeHotspotSettings,
  openNativeTypedFilePicker,
  openNativeWifiPanel,
  pullNativeFileFromPeer,
  readShareServerStatus,
  removeNativeSharedByPackage,
  removeNativeSharedFile,
  requestNativeAllSharePermissions,
  sendNativeFilesToPeer,
  setNativeKeepScreenOn,
  setNativeShareDeviceName,
  startNativeLocalHotspot,
  startNativeReceiveMode,
  startNativeShareServer,
  stopNativeLocalHotspot,
  stopNativeShareServer,
  triggerNativeRadarScan,
} from '../utils/nativeBridge';
import { QrScannerModal, ParsedQrResult } from './QrScannerModal';
import appIconMark from '../assets/images/phonekhati_icon_mark.png';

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

type ShareStage = 'home' | 'send_studio' | 'receive_qr' | 'radar';
type StudioCategory = 'apps' | 'photos' | 'videos' | 'audio' | 'files' | 'peer_files';

export function QuickShareView() {
  const isNative = isRunningInNativeApk();
  const [stage, setStage] = useState<ShareStage>('home');
  const [category, setCategory] = useState<StudioCategory>('apps');
  const [status, setStatus] = useState<ShareServerStatus>(EMPTY_STATUS);
  const [missingPerms, setMissingPerms] = useState(0);

  const [wifiQrDataUrl, setWifiQrDataUrl] = useState('');
  const [portalQrDataUrl, setPortalQrDataUrl] = useState('');
  const [showBrowserQr, setShowBrowserQr] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [connectedPeer, setConnectedPeer] = useState<SharePeer | null>(null);
  const [peerFiles, setPeerFiles] = useState<ShareSharedFile[]>([]);
  const [loadingPeerFiles, setLoadingPeerFiles] = useState(false);

  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [appsLoaded, setAppsLoaded] = useState(false);
  const [appSearch, setAppSearch] = useState('');
  const [showSystemApps, setShowSystemApps] = useState(false);

  const [radarSearch, setRadarSearch] = useState('');
  const [connectingIp, setConnectingIp] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const [previewFiles, setPreviewFiles] = useState<ShareSharedFile[]>([]);
  const previewInputRef = useRef<HTMLInputElement | null>(null);
  const lastSeenConnectAtRef = useRef<number>(0);

  // One-time send/receive review popup (dismissed key persisted per session/batch timestamp)
  const [dismissedReviewKey, setDismissedReviewKey] = useState<string>(() => {
    try {
      return window.localStorage.getItem('pk_share_last_review_key') || '';
    } catch {
      return '';
    }
  });
  const [activeReview, setActiveReview] = useState<ShareCompletedBatch | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const syncStatus = useCallback(() => {
    if (!isNative) return;
    const next = readShareServerStatus();
    if (next) setStatus(next);
    setMissingPerms(getNativeMissingPermissionsCount());
  }, [isNative]);

  useEffect(() => {
    if (!isNative) return;
    syncStatus();
    const timer = window.setInterval(syncStatus, 1000);
    return () => window.clearInterval(timer);
  }, [isNative, syncStatus]);

  // Keep screen awake during active sharing/receiving so Android never drops the Hotspot
  useEffect(() => {
    if (!isNative) return;
    setNativeKeepScreenOn(stage !== 'home');
    return () => {
      setNativeKeepScreenOn(false);
    };
  }, [isNative, stage]);

  // Always attach connected peer whenever handshake completes (stay on current screen cleanly!)
  useEffect(() => {
    const lp = status.lastConnectedPeer;
    if (!lp || !lp.atMs || lp.atMs <= lastSeenConnectAtRef.current) return;
    lastSeenConnectAtRef.current = lp.atMs;
    setConnectedPeer({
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
    });
    showToast(`${lp.deviceName} যুক্ত হয়েছে`);
  }, [status.lastConnectedPeer, showToast]);

  // Show one-time review summary whenever a new send or receive batch completes
  useEffect(() => {
    const batch = status.lastCompleted;
    if (!batch || !batch.id || !Array.isArray(batch.files) || batch.files.length === 0) return;
    const key = `${batch.id}:${batch.atMs}`;
    if (key === dismissedReviewKey) return;
    setActiveReview(batch);
  }, [status.lastCompleted, dismissedReviewKey]);

  const handleDismissReview = useCallback(() => {
    if (activeReview) {
      const key = `${activeReview.id}:${activeReview.atMs}`;
      setDismissedReviewKey(key);
      try {
        window.localStorage.setItem('pk_share_last_review_key', key);
      } catch {
        // ignore storage errors
      }
    }
    setActiveReview(null);
  }, [activeReview]);

  // Receiver Hotspot QR
  useEffect(() => {
    let active = true;
    const qr = status.hotspot?.active && status.hotspot?.wifiQr ? status.hotspot.wifiQr : '';
    if (!qr) {
      setWifiQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qr, { width: 240, margin: 2, color: { dark: '#030B16', light: '#F8FAFC' }, errorCorrectionLevel: 'M' })
      .then((u) => active && setWifiQrDataUrl(u))
      .catch(() => active && setWifiQrDataUrl(''));
    return () => {
      active = false;
    };
  }, [status.hotspot?.active, status.hotspot?.wifiQr]);

  // Optional Browser Portal QR (for phones without PhoneKhati)
  useEffect(() => {
    let active = true;
    const url = status.running && status.primaryUrl ? status.primaryUrl : '';
    if (!url) {
      setPortalQrDataUrl('');
      return;
    }
    QRCode.toDataURL(url, { width: 240, margin: 2, color: { dark: '#030B16', light: '#F8FAFC' }, errorCorrectionLevel: 'M' })
      .then((u) => active && setPortalQrDataUrl(u))
      .catch(() => active && setPortalQrDataUrl(''));
    return () => {
      active = false;
    };
  }, [status.running, status.primaryUrl]);

  // Load real installed apps (with original icons) in Send Studio
  useEffect(() => {
    if (stage !== 'send_studio' || category !== 'apps' || appsLoaded) return;
    if (!isNative) {
      setInstalledApps([
        {
          packageName: 'com.phonekhati.app',
          appName: 'ফোন খাঁটি',
          versionName: '1.0',
          sizeBytes: 5_400_000,
          isSelf: true,
          isSystem: false,
          icon: appIconMark,
        },
      ]);
      setAppsLoaded(true);
      return;
    }
    setInstalledApps(listNativeInstalledApps());
    setAppsLoaded(true);
  }, [stage, category, appsLoaded, isNative]);

  const peers = status.peers || [];
  const activePeer = connectedPeer || (peers.length > 0 ? peers[0] : null);

  const filteredPeers = useMemo(() => {
    const q = radarSearch.trim().toLowerCase();
    if (!q) return peers;
    return peers.filter(
      (p) =>
        p.deviceName.toLowerCase().includes(q) ||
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

  const categoryItems = useMemo(() => {
    if (category === 'photos') return sharedList.filter((f) => f.kind === 'photo' || f.mime.startsWith('image/'));
    if (category === 'videos') return sharedList.filter((f) => f.kind === 'video' || f.mime.startsWith('video/'));
    if (category === 'audio') return sharedList.filter((f) => f.kind === 'audio' || f.mime.startsWith('audio/'));
    if (category === 'files') return sharedList.filter((f) => !['photo', 'video', 'audio', 'app'].includes(f.kind || ''));
    return [];
  }, [category, sharedList]);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
      showToast(`${label} কপি হয়েছে`);
      window.setTimeout(() => setCopiedText((c) => (c === text ? null : c)), 1800);
    } catch {
      showToast('কপি করা যায়নি');
    }
  };

  // True SHAREit SEND: Sender picks files first (no confusing Hotspot QR on Sender!)
  const handleStartSend = () => {
    if (isNative) {
      if (getNativeMissingPermissionsCount() > 0) {
        requestNativeAllSharePermissions();
      }
      startNativeShareServer();
    }
    setStage('send_studio');
    setCategory('apps');
  };

  // True SHAREit RECEIVE: Receiver turns ON offline Hotspot automatically & SHOWS the QR code
  const handleStartReceive = () => {
    setStage('receive_qr');
    setShowBrowserQr(false);
    setConnectedPeer(null);
    if (!isNative) {
      showToast('অটো-হটস্পট ও QR রিসিভার PhoneKhati Android APK-তে চালু হয়');
      return;
    }
    startNativeLocalHotspot();
    window.setTimeout(syncStatus, 400);
  };

  // Optional Radar search screen
  const handleOpenRadar = () => {
    setStage('radar');
    if (!isNative) return;
    if (!startNativeReceiveMode()) {
      startNativeShareServer();
      triggerNativeRadarScan();
    }
    window.setTimeout(syncStatus, 400);
  };

  const handleCloseAll = () => {
    setConnectedPeer(null);
    setPeerFiles([]);
    setShowBrowserQr(false);
    setScannerOpen(false);
    setStage('home');
    if (isNative) {
      setNativeKeepScreenOn(false);
      disconnectNativeJoinedHotspot();
      stopNativeLocalHotspot();
      stopNativeShareServer();
      window.setTimeout(syncStatus, 250);
    }
  };

  const handleLoadPeerFiles = useCallback(
    (peer: SharePeer) => {
      if (!isNative) return;
      setLoadingPeerFiles(true);
      try {
        const res = fetchNativePeerFiles(peer.url);
        setPeerFiles(res.sharedFiles || []);
      } finally {
        setLoadingPeerFiles(false);
      }
    },
    [isNative],
  );

  const handleConnectPeer = useCallback(
    (peer: SharePeer, openPeerFiles: boolean) => {
      setConnectedPeer(peer);
      if (isNative) connectNativeSharePeer(peer.url);
      if (stage === 'radar') {
        setStage('send_studio');
      }
      if (openPeerFiles) {
        setCategory('peer_files');
        handleLoadPeerFiles(peer);
      } else {
        setCategory('apps');
      }
      showToast(`${peer.deviceName} যুক্ত হয়েছে`);
    },
    [isNative, stage, handleLoadPeerFiles, showToast],
  );

  // Sender scans Receiver's Hotspot QR → auto-joins Hotspot → auto-handshakes → auto-sends ALL selected files!
  const handleQrDetected = useCallback(
    (res: ParsedQrResult) => {
      setScannerOpen(false);
      if (res.type === 'wifi') {
        const autoSend = sharedList.length > 0;
        setStage('send_studio');
        if (!isNative) {
          showToast(`হটস্পট QR পাওয়া গেছে: ${res.ssid} (Android APK-তে সরাসরি যুক্ত হয়ে ফাইল যাবে)`);
          return;
        }
        startNativeShareServer();
        const ok = connectNativeToHotspotAndSend(res.ssid, res.password, autoSend);
        if (ok) {
          showToast(
            autoSend
              ? `যুক্ত হচ্ছে: ${res.ssid} — যুক্ত হলেই ${sharedList.length}টি ফাইল নিজে থেকে যাবে`
              : `যুক্ত হচ্ছে: ${res.ssid}...`,
          );
        } else {
          showToast('রিসিভারের হটস্পটে যুক্ত হওয়া যায়নি');
        }
        window.setTimeout(syncStatus, 450);
        return;
      }

      if (res.type === 'url' || (res.type === 'text' && looksLikeIpOrUrl(res.raw))) {
        const target = res.type === 'url' ? res.url : res.raw;
        if (!isNative) {
          showToast(`লিংক পাওয়া গেছে: ${target}`);
          return;
        }
        startNativeShareServer();
        const out = connectNativeSharePeer(target);
        syncStatus();
        if (out.ok && out.url) {
          const latest = readShareServerStatus();
          const found = latest?.peers?.find((p) => p.url === out.url) || {
            deviceId: out.url,
            deviceName: target.replace(/^https?:\/\//i, '').split('/')[0],
            model: '',
            code: '----',
            ip: target.replace(/^https?:\/\//i, '').split(':')[0],
            port: 8787,
            url: out.url,
            sharedCount: 0,
            lastSeenMs: Date.now(),
            source: 'qr',
          };
          setConnectedPeer(found);
          setStage('send_studio');
          if (sharedList.length > 0) {
            sendNativeFilesToPeer(found.url);
            showToast(`${found.deviceName}-এ ${sharedList.length}টি ফাইল পাঠানো হচ্ছে...`);
          } else {
            showToast(`${found.deviceName} যুক্ত হয়েছে`);
          }
        } else {
          showToast(out.error || 'রিসিভার ফোনে পৌঁছানো যায়নি');
        }
        return;
      }

      showToast('রিসিভার ফোনের স্ক্রিনে থাকা হটস্পট QR কোড স্ক্যান করুন');
    },
    [isNative, sharedList.length, syncStatus, showToast],
  );

  const handleDirectIpConnect = () => {
    const raw = radarSearch.trim();
    if (!raw || !isNative) return;
    setConnectingIp(true);
    try {
      startNativeShareServer();
      const res = connectNativeSharePeer(raw);
      syncStatus();
      if (res.ok && res.url) {
        const latest = readShareServerStatus();
        const found = latest?.peers?.find((p) => p.url === res.url) || {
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
        handleConnectPeer(found, false);
      } else {
        showToast(res.error || 'পাওয়া যায়নি');
      }
    } finally {
      setConnectingIp(false);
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
            name: `${app.appName}.apk`,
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
    } else if (!addNativeInstalledAppApk(app.packageName)) {
      showToast('APK এক্সেস করা যায়নি');
    }
    syncStatus();
  };

  const handlePickMedia = (mime: string) => {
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

  // True SHAREit SEND button: sends immediately if connected, otherwise opens Camera QR Scanner to scan Receiver!
  const handleSendNow = () => {
    if (sharedList.length === 0) {
      showToast('আগে অন্তত ১টি অ্যাপ বা ফাইল বাছাই করুন');
      return;
    }
    if (activePeer && isNative) {
      setConnectedPeer(activePeer);
      if (sendNativeFilesToPeer(activePeer.url)) {
        showToast(`${activePeer.deviceName}-এ পাঠানো হচ্ছে...`);
        window.setTimeout(syncStatus, 250);
      } else {
        showToast('পাঠানো শুরু করা যায়নি — আবার চেষ্টা করুন');
      }
      return;
    }
    // Not connected yet → Sender opens Camera QR Scanner to scan Receiver's QR code
    setScannerOpen(true);
  };

  const handleSaveName = () => {
    const cleaned = draftName.trim();
    if (cleaned) {
      if (isNative) {
        setNativeShareDeviceName(cleaned);
        syncStatus();
      } else {
        setStatus((prev) => ({ ...prev, deviceName: cleaned }));
      }
    }
    setEditingName(false);
  };

  const transfer = status.transfer;
  const hotspot = status.hotspot;
  const radio = status.radio;
  const queryIsIp = looksLikeIpOrUrl(radarSearch);
  const receivedList = status.receivedFiles || [];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <input ref={previewInputRef} type="file" multiple onChange={handlePreviewInput} className="hidden" />

      {/* Minimal Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {stage !== 'home' && (
            <button
              type="button"
              onClick={() => (stage === 'radar' ? setStage('send_studio') : setStage('home'))}
              aria-label="পিছনে যান"
              className="w-9 h-9 rounded-xl border border-slate-800 bg-[#0C121B] hover:border-cyan-500/50 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-50 leading-tight">দ্রুত শেয়ার</h2>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-mono text-cyan-400">PK-{status.radarCode || '----'}</span>
              <span>·</span>
              {editingName ? (
                <span className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={draftName}
                    maxLength={24}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                    className="w-24 rounded border border-cyan-500/50 bg-[#070C14] px-1.5 py-0.5 text-xs text-slate-100 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="text-[11px] font-bold text-cyan-400 cursor-pointer"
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
                  className="inline-flex items-center gap-1 hover:text-cyan-300 cursor-pointer truncate"
                >
                  <span className="truncate max-w-[130px]">{status.deviceName || 'আমার ফোন'}</span>
                  <Pencil className="w-3 h-3 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </div>

        {(stage !== 'home' || status.running || hotspot?.active) && (
          <button
            type="button"
            onClick={handleCloseAll}
            className="text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
          >
            বন্ধ করুন
          </button>
        )}
      </div>

      {toast && (
        <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2 text-xs font-medium text-cyan-200 text-center">
          {toast}
        </div>
      )}

      {/* Live Transfer Progress Bar (visible on both Sender and Receiver!) */}
      {transfer && (transfer.active || transfer.error) && (
        <div
          className={`rounded-2xl border p-4 space-y-2 ${
            transfer.error && !transfer.active ? 'border-rose-500/40 bg-rose-500/10' : 'border-cyan-500/40 bg-cyan-500/10'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="text-slate-100 truncate">
              {transfer.active
                ? `${transfer.direction === 'send' ? 'পাঠানো হচ্ছে' : 'নেওয়া হচ্ছে'} (${transfer.doneFiles}/${transfer.totalFiles}) · ${transfer.label}`
                : transfer.error}
            </span>
            {transfer.active && <span className="font-mono text-cyan-300">{transfer.progressPct}%</span>}
          </div>
          {transfer.active && (
            <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${Math.max(4, transfer.progressPct)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* ========== HOME: ULTRA-CLEAN 2 BUTTONS (TRUE SHAREit ROLES) ========== */}
      {stage === 'home' && (
        <div className="space-y-5 pt-2">
          {isNative && missingPerms > 0 && (
            <button
              type="button"
              onClick={() => {
                requestNativeAllSharePermissions();
                window.setTimeout(syncStatus, 1000);
              }}
              className="w-full rounded-2xl border border-amber-500/45 bg-amber-500/10 hover:bg-amber-500/20 px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-5 h-5 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200">সব পারমিশন একবারে চালু করুন</div>
                  <div className="text-[11px] text-amber-200/75 truncate">Wi-Fi, Bluetooth, ক্যামেরা ও ফাইল ({missingPerms}টি বাকি)</div>
                </div>
              </div>
              <span className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-slate-950 shrink-0">
                Allow
              </span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={handleStartSend}
              className="aspect-[4/5] sm:aspect-[4/3] rounded-3xl border border-cyan-500/35 bg-gradient-to-b from-[#0E2231] to-[#0A131C] hover:border-cyan-400 flex flex-col items-center justify-center gap-4 p-5 cursor-pointer transition-all group"
            >
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-cyan-500 text-slate-950 flex items-center justify-center shadow-[0_0_28px_rgba(34,211,238,0.28)] group-hover:scale-105 transition-transform">
                <ArrowUpRight className="w-9 h-9 sm:w-10 sm:h-10 stroke-[2.5]" />
              </div>
              <div className="text-center">
                <div className="text-xl sm:text-2xl font-bold text-slate-50">পাঠান</div>
                <div className="text-[11px] text-slate-400 mt-0.5">ফাইল বাছাই → QR স্ক্যান</div>
              </div>
            </button>

            <button
              type="button"
              onClick={handleStartReceive}
              className="aspect-[4/5] sm:aspect-[4/3] rounded-3xl border border-emerald-500/35 bg-gradient-to-b from-[#0C2420] to-[#0A1418] hover:border-emerald-400 flex flex-col items-center justify-center gap-4 p-5 cursor-pointer transition-all group"
            >
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shadow-[0_0_28px_rgba(16,185,129,0.28)] group-hover:scale-105 transition-transform">
                <ArrowDownLeft className="w-9 h-9 sm:w-10 sm:h-10 stroke-[2.5]" />
              </div>
              <div className="text-center">
                <div className="text-xl sm:text-2xl font-bold text-slate-50">গ্রহণ করুন</div>
                <div className="text-[11px] text-slate-400 mt-0.5">অটো হটস্পট ও QR দেখান</div>
              </div>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800/80 bg-[#0C121B] px-5 py-3.5 flex items-center justify-around text-center">
            <div>
              <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                <Upload className="w-3 h-3 text-cyan-400" /> পাঠানো
              </div>
              <div className="font-mono text-sm font-bold text-slate-100 mt-0.5">{formatBytes(status.bytesSent)}</div>
            </div>
            <div className="h-7 w-px bg-slate-800" />
            <div>
              <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                <Download className="w-3 h-3 text-emerald-400" /> প্রাপ্ত
              </div>
              <div className="font-mono text-sm font-bold text-slate-100 mt-0.5">{formatBytes(status.bytesReceived)}</div>
            </div>
            <div className="h-7 w-px bg-slate-800" />
            <div>
              <div className="text-[11px] text-slate-400">ফাইল</div>
              <div className="font-mono text-sm font-bold text-slate-100 mt-0.5">{receivedList.length}</div>
            </div>
          </div>

          {receivedList.length > 0 && (
            <div className="rounded-xl border border-slate-800/80 bg-[#0C121B] px-4 py-2.5 flex items-center gap-2 text-[11px] text-slate-400">
              <FolderOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>প্রাপ্ত ফাইল দেখতে ফোনের <strong className="text-slate-200">Files → Downloads/PhoneKhati</strong> ফোল্ডার খুলুন।</span>
            </div>
          )}
        </div>
      )}

      {/* ========== RECEIVE: AUTO HOTSPOT + SHOWS 1 CRYSTAL-CLEAR QR ========== */}
      {stage === 'receive_qr' && (
        <div className="space-y-4">
          <section className="rounded-3xl border border-emerald-500/35 bg-[#0C121B] p-6 flex flex-col items-center text-center gap-5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-50">
              <Radio className={`w-4 h-4 text-emerald-400 ${hotspot?.active || hotspot?.starting ? 'animate-pulse' : ''}`} />
              {activePeer
                ? `যুক্ত: ${activePeer.deviceName} — ফাইল আসছে...`
                : hotspot?.active
                  ? 'হটস্পট চালু — প্রেরককে এই QR স্ক্যান করতে দিন'
                  : hotspot?.starting
                    ? 'হটস্পট চালু হচ্ছে...'
                    : 'হটস্পট প্রস্তুত করা হচ্ছে'}
            </div>

            {activePeer && (
              <div className="w-full rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-bold text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {activePeer.deviceName} (PK-{activePeer.code}) সংযুক্ত আছে
              </div>
            )}

            {isNative && radio && !radio.locationEnabled && !hotspot?.active && (
              <div className="w-full rounded-xl border border-amber-500/45 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
                অটো-হটস্পট চালু করতে ফোনের Location চালু করুন
              </div>
            )}

            {isNative && radio && !activePeer && (radio.routerWifiOn || radio.mobileDataOn) && (
              <div className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-[#070C14] px-3.5 py-2 text-[11px] text-slate-300 text-left">
                <span>ভালো ও স্থায়ী সংযোগের জন্য অন্য Wi-Fi ও মোবাইল ডেটা বন্ধ রাখুন</span>
                {radio.routerWifiOn && (
                  <button
                    type="button"
                    onClick={() => openNativeWifiPanel()}
                    className="text-cyan-300 hover:text-cyan-200 font-semibold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    Wi-Fi প্যানেল
                  </button>
                )}
              </div>
            )}

            {/* Primary QR: Receiver Hotspot QR (or optional Browser QR for friends without PhoneKhati) */}
            {!showBrowserQr && hotspot?.active && wifiQrDataUrl ? (
              <div className="space-y-3 flex flex-col items-center">
                <div className="rounded-2xl bg-slate-50 p-3 shadow-[0_0_30px_rgba(16,185,129,0.2)]">
                  <img src={wifiQrDataUrl} alt="রিসিভার হটস্পট QR" className="w-52 h-52 object-contain" />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-mono">
                  <span className="rounded-lg bg-[#070C14] border border-slate-800 px-3 py-1.5 text-slate-100">
                    {hotspot.ssid}
                  </span>
                  {hotspot.password && (
                    <button
                      type="button"
                      onClick={() => handleCopy(hotspot.password, 'পাসওয়ার্ড')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#070C14] border border-slate-800 hover:border-emerald-500/40 px-3 py-1.5 text-emerald-300 cursor-pointer"
                    >
                      {hotspot.password}
                      <Copy className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                  যে ফোন থেকে ফাইল পাঠাবে, সেই ফোনে <strong className="text-cyan-300">“পাঠান”</strong> চেপে এই QR স্ক্যান করলেই সরাসরি ফাইল চলে আসবে।
                </p>
              </div>
            ) : showBrowserQr && portalQrDataUrl ? (
              <div className="space-y-3 flex flex-col items-center w-full max-w-xs">
                <div className="rounded-2xl bg-slate-50 p-3">
                  <img src={portalQrDataUrl} alt="ব্রাউজার QR" className="w-52 h-52 object-contain" />
                </div>
                <div className="w-full flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#070C14] px-3 py-2">
                  <span className="font-mono text-xs text-cyan-300 truncate flex-1 select-all">{status.primaryUrl}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(status.primaryUrl, 'লিংক')}
                    className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 cursor-pointer"
                  >
                    {copiedText === status.primaryUrl ? 'কপিড' : 'কপি'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const msg = `ফোন খাঁটি শেয়ার লিংক:\n${status.primaryUrl}`;
                    if (!(isNative && nativeShareText('দ্রুত শেয়ার', msg))) {
                      handleCopy(msg, 'লিংক');
                    }
                  }}
                  className="text-xs text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" /> লিংক শেয়ার করুন
                </button>
              </div>
            ) : (
              <div className="w-52 h-52 rounded-2xl border border-dashed border-slate-700 bg-[#070C14] flex flex-col items-center justify-center gap-2 p-4">
                <Wifi className={`w-8 h-8 text-emerald-400 ${hotspot?.starting ? 'animate-pulse' : 'opacity-60'}`} />
                <span className="text-xs text-slate-400 leading-relaxed">
                  {hotspot?.error || (isNative ? 'এক ক্লিকে হটস্পট চালু হচ্ছে...' : 'Android APK-তে অটো-হটস্পট ও QR চালু হবে')}
                </span>
              </div>
            )}

            {/* Show error fallback ONLY when an actual error happened */}
            {isNative && hotspot?.error && !hotspot?.active && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => startNativeLocalHotspot()}
                  className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
                >
                  আবার চেষ্টা
                </button>
                <button
                  type="button"
                  onClick={() => openNativeHotspotSettings()}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" /> হটস্পট সেটিংস
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => setShowBrowserQr((v) => !v)}
                className="text-xs font-medium text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                {showBrowserQr ? 'হটস্পট QR দেখুন' : 'অ্যাপ ছাড়া নিতে ব্রাউজার QR'}
              </button>
              <button
                type="button"
                onClick={handleOpenRadar}
                className="text-xs font-medium text-slate-400 hover:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Radar className="w-3.5 h-3.5" /> রাডার
              </button>
            </div>
          </section>

          {receivedList.length > 0 && (
            <div className="rounded-xl border border-slate-800/80 bg-[#0C121B] px-4 py-2.5 flex items-center gap-2 text-[11px] text-slate-400">
              <FolderOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>রিসিভ করা ফাইল একবার দেখার পর ফোনের <strong className="text-slate-200">Files → Downloads/PhoneKhati</strong> থেকে দেখতে পারবেন।</span>
            </div>
          )}
        </div>
      )}

      {/* ========== SEND STUDIO: PICK FILES FIRST → STICKY "পাঠান" → CAMERA QR SCAN ========== */}
      {stage === 'send_studio' && (
        <div className="space-y-4">
          {/* Live radio conflict banners (only when actually blocking or interfering) */}
          {isNative && radio && !radio.wifiEnabled && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <span className="font-medium">Wi-Fi সুইচ বন্ধ আছে — হটস্পটে যুক্ত হতে Wi-Fi চালু করুন</span>
              <button
                type="button"
                onClick={() => openNativeWifiPanel()}
                className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-slate-950 whitespace-nowrap cursor-pointer shrink-0"
              >
                Wi-Fi চালু করুন
              </button>
            </div>
          )}

          {isNative && radio && radio.wifiEnabled && !activePeer && (radio.routerWifiOn || radio.mobileDataOn) && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-[#0C121B] px-3.5 py-2 text-[11px] text-slate-300">
              <span>ভালো ও স্থায়ী সংযোগের জন্য অন্য Wi-Fi ও মোবাইল ডেটা বন্ধ রাখুন</span>
              {radio.routerWifiOn && (
                <button
                  type="button"
                  onClick={() => openNativeWifiPanel()}
                  className="text-cyan-300 hover:text-cyan-200 font-semibold whitespace-nowrap cursor-pointer shrink-0"
                >
                  Wi-Fi প্যানেল
                </button>
              )}
            </div>
          )}

          {/* Connection status bar */}
          {(activePeer || hotspot?.joining || hotspot?.joinStatus) && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
                activePeer
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : hotspot?.joining
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 animate-pulse'
                    : hotspot?.joinStatus?.includes('যায়নি') || hotspot?.joinStatus?.includes('সমস্যা')
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                      : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
              }`}
            >
              <span className="font-semibold flex items-center gap-1.5 truncate">
                {activePeer ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Radio className="w-4 h-4 shrink-0" />}
                {activePeer ? `যুক্ত: ${activePeer.deviceName}` : hotspot?.joinStatus || 'রিসিভারের হটস্পটে যুক্ত হচ্ছে...'}
              </span>
              {!activePeer && (
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="text-cyan-300 underline cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" /> স্ক্যান
                </button>
              )}
            </div>
          )}

          {/* Clean Underline Category Tabs */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-800">
            <div className="flex items-center gap-4 overflow-x-auto">
              {[
                { id: 'apps' as StudioCategory, label: 'অ্যাপস' },
                { id: 'photos' as StudioCategory, label: 'ছবি' },
                { id: 'videos' as StudioCategory, label: 'ভিডিও' },
                { id: 'audio' as StudioCategory, label: 'অডিও' },
                { id: 'files' as StudioCategory, label: 'ফাইল' },
                ...(activePeer ? [{ id: 'peer_files' as StudioCategory, label: 'প্রাপ্ত' }] : []),
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setCategory(t.id);
                    if (t.id === 'peer_files' && activePeer) handleLoadPeerFiles(activePeer);
                  }}
                  className={`pb-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
                    category === t.id
                      ? 'text-cyan-300 border-cyan-400'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleOpenRadar}
              className="pb-2 text-[11px] font-medium text-slate-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Radar className="w-3.5 h-3.5" /> রাডার
            </button>
          </div>

          {/* APPS GRID WITH REAL ORIGINAL APP ICONS */}
          {category === 'apps' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder="অ্যাপ খুঁজুন..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-800 bg-[#0C121B] pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowSystemApps((s) => !s)}
                  className={`min-h-[40px] rounded-xl border px-3 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    showSystemApps ? 'border-cyan-500/50 text-cyan-300 bg-cyan-500/10' : 'border-slate-800 text-slate-400 bg-[#0C121B]'
                  }`}
                >
                  সিস্টেম
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 pb-4">
                {filteredApps.map((app) => {
                  const checked = selectedPackageSet.has(app.packageName);
                  const iconSrc = app.icon || (app.isSelf ? appIconMark : '');
                  return (
                    <button
                      key={app.packageName}
                      type="button"
                      onClick={() => handleToggleAppApk(app)}
                      className={`relative rounded-2xl border p-3 flex flex-col items-center text-center gap-2 cursor-pointer transition-colors ${
                        checked
                          ? 'border-cyan-400 bg-cyan-500/15'
                          : 'border-slate-800/90 bg-[#0C121B] hover:border-slate-700'
                      }`}
                    >
                      {checked && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                      {iconSrc ? (
                        <img
                          src={iconSrc}
                          alt={app.appName}
                          className="w-12 h-12 rounded-xl object-contain shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center shrink-0">
                          <Package className="w-6 h-6 text-cyan-400" />
                        </div>
                      )}
                      <div className="w-full min-w-0">
                        <div className="text-[11px] font-semibold text-slate-100 truncate">
                          {app.appName}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {formatBytes(app.sizeBytes)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* PHOTOS / VIDEOS / AUDIO / FILES */}
          {(category === 'photos' || category === 'videos' || category === 'audio' || category === 'files') && (
            <div className="space-y-3 pb-4">
              <button
                type="button"
                onClick={() =>
                  handlePickMedia(
                    category === 'photos' ? 'image/*' : category === 'videos' ? 'video/*' : category === 'audio' ? 'audio/*' : '*/*',
                  )
                }
                className="w-full min-h-[124px] rounded-2xl border border-dashed border-cyan-500/45 hover:border-cyan-400 bg-[#0C121B] flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                {category === 'photos' && <ImageIcon className="w-7 h-7 text-cyan-400" />}
                {category === 'videos' && <Film className="w-7 h-7 text-cyan-400" />}
                {category === 'audio' && <Music className="w-7 h-7 text-cyan-400" />}
                {category === 'files' && <FolderOpen className="w-7 h-7 text-cyan-400" />}
                <span className="text-sm font-semibold text-slate-100">
                  {category === 'photos' && 'ছবি বাছাই করুন'}
                  {category === 'videos' && 'ভিডিও বাছাই করুন'}
                  {category === 'audio' && 'অডিও বাছাই করুন'}
                  {category === 'files' && 'যেকোনো ফাইল / APK বাছাই করুন'}
                </span>
              </button>

              {categoryItems.length > 0 && (
                <div className="rounded-2xl border border-slate-800 bg-[#0C121B] divide-y divide-slate-800">
                  {categoryItems.map((f) => {
                    const Icon = fileIcon(f.mime, f.name, f.kind);
                    return (
                      <div key={f.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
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
                          className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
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

          {/* PEER FILES */}
          {category === 'peer_files' && activePeer && (
            <div className="rounded-2xl border border-slate-800 bg-[#0C121B] p-4 space-y-3 pb-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">{activePeer.deviceName}-এর ফাইল</span>
                <button
                  type="button"
                  onClick={() => handleLoadPeerFiles(activePeer)}
                  className="text-xs text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPeerFiles ? 'animate-spin' : ''}`} /> রিফ্রেশ
                </button>
              </div>
              {peerFiles.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">এখনো কোনো ফাইল দেওয়া হয়নি</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {peerFiles.map((pf) => (
                    <div key={pf.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">{pf.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">{formatBytes(pf.sizeBytes)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => pullNativeFileFromPeer(activePeer.url, pf.id, pf.name)}
                        className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 cursor-pointer"
                      >
                        নিন
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Sticky Bottom Send Action Bar — ALWAYS visible after selecting files */}
          <div className="sticky bottom-3 z-30 rounded-2xl border border-cyan-500/55 bg-[#0A131E]/95 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3 shadow-[0_12px_32px_rgba(0,0,0,0.72)]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100 truncate">
                {sharedList.length}টি বাছাই · <span className="font-mono text-cyan-300">{formatBytes(totalSelectedBytes)}</span>
              </div>
              <div className="text-[10px] truncate mt-0.5">
                {activePeer ? (
                  <span className="text-emerald-400">যুক্ত: {activePeer.deviceName}</span>
                ) : (
                  <span className="text-slate-400">চাপলে রিসিভারের QR স্ক্যানার খুলবে</span>
                )}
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
                  className="text-xs text-slate-400 hover:text-rose-400 cursor-pointer px-2"
                >
                  মুছুন
                </button>
              )}
              <button
                type="button"
                onClick={handleSendNow}
                disabled={Boolean(transfer?.active) || sharedList.length === 0}
                className="min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 px-6 text-sm font-bold text-slate-950 inline-flex items-center gap-1.5 cursor-pointer shadow-[0_0_22px_rgba(34,211,238,0.3)]"
              >
                {activePeer ? <Send className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                পাঠান
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========== OPTIONAL RADAR (same Wi-Fi / manual IP fallback) ========== */}
      {stage === 'radar' && (
        <section className="rounded-3xl border border-slate-800 bg-[#0C121B] p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-50 flex items-center gap-2">
              <Radar className="w-4 h-4 text-emerald-400 animate-pulse" />
              রাডারে ডিভাইস খোঁজা হচ্ছে
            </span>
            <button
              type="button"
              onClick={handleOpenRadar}
              className="text-xs text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${status.scanningRadar ? 'animate-spin' : ''}`} />
              স্ক্যান
            </button>
          </div>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="w-full min-h-[46px] rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            ক্যামেরা দিয়ে রিসিভারের QR স্ক্যান করুন
          </button>

          <div className="flex justify-center">
            <div className="relative w-[220px] h-[220px]">
              <svg viewBox="0 0 220 220" className="w-full h-full">
                <defs>
                  <radialGradient id="pkRecSonar3" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="rgba(16,185,129,0.16)" />
                    <stop offset="100%" stopColor="rgba(6,10,16,0.9)" />
                  </radialGradient>
                  <linearGradient id="pkRecWedge3" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="rgba(16,185,129,0)" />
                    <stop offset="100%" stopColor="rgba(16,185,129,0.45)" />
                  </linearGradient>
                </defs>
                <circle cx="110" cy="110" r="102" fill="url(#pkRecSonar3)" stroke="rgba(30,41,59,0.9)" />
                <circle cx="110" cy="110" r="78" fill="none" stroke="rgba(16,185,129,0.2)" strokeDasharray="3 4" />
                <circle cx="110" cy="110" r="54" fill="none" stroke="rgba(16,185,129,0.24)" />
                <circle cx="110" cy="110" r="30" fill="none" stroke="rgba(16,185,129,0.3)" />
                <g>
                  <path d="M110,110 L110,10 A100,100 0 0,1 180,39 Z" fill="url(#pkRecWedge3)" />
                  <line x1="110" y1="110" x2="110" y2="10" stroke="rgba(16,185,129,0.9)" strokeWidth="1.5" />
                  <animateTransform attributeName="transform" type="rotate" from="0 110 110" to="360 110 110" dur="2.6s" repeatCount="indefinite" />
                </g>
                <circle cx="110" cy="110" r="16" fill="#0C121B" stroke="#10B981" strokeWidth="2" />
                <text x="110" y="114" textAnchor="middle" fill="#E2E8F0" fontSize="8.5" fontFamily="monospace" fontWeight="700">আমি</text>
              </svg>

              {filteredPeers.map((peer, idx) => {
                const pos = deterministicNodePosition(peer, idx, filteredPeers.length);
                return (
                  <button
                    key={peer.deviceId}
                    type="button"
                    onClick={() => handleConnectPeer(peer, false)}
                    style={{ left: `${(pos.x / 220) * 100}%`, top: `${(pos.y / 220) * 100}%` }}
                    className="-translate-x-1/2 -translate-y-1/2 absolute flex flex-col items-center gap-0.5 cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-full bg-emerald-500 text-slate-950 border-2 border-emerald-200 flex items-center justify-center shadow-lg">
                      <Smartphone className="w-4 h-4" />
                    </span>
                    <span className="max-w-[82px] truncate rounded bg-[#060A10]/95 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">
                      {peer.deviceName}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={radarSearch}
                onChange={(e) => setRadarSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && queryIsIp && handleDirectIpConnect()}
                placeholder="নাম, PK-আইডি বা IP লিখুন"
                className="w-full min-h-[40px] rounded-xl border border-slate-700 bg-[#070C14] pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>
            {queryIsIp && (
              <button
                type="button"
                onClick={handleDirectIpConnect}
                disabled={connectingIp}
                className="min-h-[40px] rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 cursor-pointer"
              >
                {connectingIp ? '...' : 'যুক্ত হোন'}
              </button>
            )}
          </div>

          {filteredPeers.length > 0 && (
            <div className="space-y-2">
              {filteredPeers.map((p) => (
                <button
                  key={p.deviceId}
                  type="button"
                  onClick={() => handleConnectPeer(p, false)}
                  className="w-full rounded-xl border border-emerald-500/45 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-3 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="text-left min-w-0">
                    <div className="text-sm font-bold text-slate-50 truncate">{p.deviceName}</div>
                    <div className="font-mono text-[11px] text-emerald-300">PK-{p.code}</div>
                  </div>
                  <span className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950">যুক্ত হোন</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleQrDetected}
        title="রিসিভারের QR কোড স্ক্যান করুন"
      />

      {/* One-time Send / Receive Review Modal */}
      {activeReview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-700 bg-[#0C121B] p-5 space-y-4 shadow-[0_20px_60px_rgba(0,0,0,0.85)]">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  activeReview.direction === 'send'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-50 leading-tight">
                  {activeReview.direction === 'send' ? 'পাঠানো সম্পন্ন হয়েছে' : 'রিসিভ সম্পন্ন হয়েছে'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 font-mono">
                  {activeReview.files.length}টি ফাইল ·{' '}
                  {formatBytes(activeReview.files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0))}
                </p>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-800 bg-[#070C14] divide-y divide-slate-800/80">
              {activeReview.files.map((rf, idx) => {
                const Icon = fileIcon('', rf.name);
                return (
                  <div key={`${rf.name}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          activeReview.direction === 'send' ? 'text-cyan-400' : 'text-emerald-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">{rf.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {formatBytes(rf.sizeBytes)}{rf.savedAt ? ` · ${rf.savedAt}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#070C14] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-300">
              {activeReview.direction === 'receive'
                ? 'এই রিভিউটি একবারই দেখানো হবে। পরে ফাইলগুলো দেখতে ফোনের Files → Downloads/PhoneKhati ফোল্ডারে যান।'
                : 'পাঠানো ফাইলগুলো স্বয়ংক্রিয়ভাবে আন-সিলেক্ট করা হয়েছে। পরে নতুন ফাইল বাছাই করে পাঠাতে পারবেন।'}
            </div>

            <button
              type="button"
              onClick={handleDismissReview}
              className={`w-full min-h-[44px] rounded-xl font-bold text-sm text-slate-950 cursor-pointer transition-colors ${
                activeReview.direction === 'send'
                  ? 'bg-cyan-500 hover:bg-cyan-400'
                  : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              দেখা হয়েছে
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
