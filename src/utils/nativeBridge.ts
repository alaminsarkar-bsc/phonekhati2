export interface NativeSensorItem {
  name: string;
  vendor: string;
  type: number;
  powerMa?: number;
}

export interface NativeHardwareSnapshot {
  isNativeApp: true;
  brand: string;
  manufacturer: string;
  model: string;
  device: string;
  board: string;
  hardware: string;
  socModel: string;
  androidVersion: string;
  sdkInt: number;
  securityPatch: string;
  ramTotalMb: number;
  ramAvailMb: number;
  storageTotalGb: number;
  storageFreeGb: number;
  storageBusType?: string;
  storageBootDevice?: string;
  storageVendor?: string;
  storageRev?: string;
  emmcOrUfsModel: string;
  emmcCid: string;
  batteryLevel: number;
  batteryTempC: number;
  batteryVoltageMv: number;
  batteryHealth: string;
  batteryTech: string;
  batteryCurrentMa: number | null;
  batteryCharging: boolean;
  displayModesHz: number[];
  sensors: NativeSensorItem[];
  cameraCount: number;
}

export interface NativeStorageBenchResult {
  sizeMb: number;
  writeMbPerSec: number;
  readMbPerSec: number;
  randWriteMbPerSec?: number;
  randReadMbPerSec?: number;
  randWriteIops?: number;
  randReadIops?: number;
  errors: number;
  busType: string;
  inferredTier: string;
}

export interface NativeRamBenchResult {
  sizeMb: number;
  writeMbPerSec: number;
  readMbPerSec: number;
  errors: number;
  ramTotalMb: number;
  ramAvailMb: number;
}

export interface ChargerTelemetry {
  level: number;
  tempC: number;
  voltageMv: number;
  currentMa: number | null;
  avgCurrentMa: number | null;
  watts: number | null;
  pluggedType: string;
  charging: boolean;
  health: string;
  full: boolean;
}

export interface NetworkLabSnapshot {
  activeTransport: string;
  airplaneMode: boolean;
  wifiEnabled: boolean;
  wifiConnected: boolean;
  wifiLinkMbps: number;
  wifiFreqMhz: number;
  wifiRssiDbm: number;
  simCount: number;
  carrierName: string;
  networkType: string;
  cellularDbm: number | null;
  btSupported: boolean;
  btEnabled: boolean;
  nfcSupported: boolean;
  nfcEnabled: boolean;
  gpsSupported: boolean;
  gpsEnabled: boolean;
}

export interface SecurityCheckResult {
  isRootedHint: boolean;
  devOptionsEnabled: boolean;
  usbDebuggingEnabled: boolean;
  testKeysBuild: boolean;
  isEmulator: boolean;
  verifiedBootState: string;
  bootloaderUnlockedHint: boolean;
  debuggableApp: boolean;
  riskScore: number;
  riskLevel: string;
  indicators: string[];
}

export type VibrateMode = 'short' | 'double' | 'heavy' | 'pulse' | 'sos' | 'stop';

export interface BiometricStatus {
  hasFingerprintHardware: boolean;
  isEnrolled: boolean;
  hasFaceHardware: boolean;
  hasIrisHardware: boolean;
  sdkInt: number;
  statusText: string;
}

export interface BiometricEvent {
  state: 'idle' | 'listening' | 'success' | 'failed' | 'error' | 'cancelled';
  message: string;
  latencyMs: number;
  timestamp: number;
}

export interface ShareSharedFile {
  id: number;
  name: string;
  sizeBytes: number;
  mime: string;
  kind?: 'app' | 'photo' | 'video' | 'audio' | 'file';
  packageName?: string;
}

export interface ShareReceivedFile {
  name: string;
  sizeBytes: number;
  savedAt: string;
}

export interface SharePeer {
  deviceId: string;
  deviceName: string;
  model: string;
  code: string;
  ip: string;
  port: number;
  url: string;
  sharedCount: number;
  lastSeenMs: number;
  source: string;
}

export interface ShareHotspotInfo {
  active: boolean;
  starting: boolean;
  ssid: string;
  password: string;
  wifiQr: string;
  error: string;
  joining?: boolean;
  joinStatus?: string;
}

export interface ShareConnectedPeer {
  deviceId: string;
  deviceName: string;
  code: string;
  ip: string;
  url: string;
  atMs: number;
}

export interface InstalledAppInfo {
  packageName: string;
  appName: string;
  versionName: string;
  sizeBytes: number;
  isSelf: boolean;
  isSystem: boolean;
  icon?: string;
}

export interface ShareDirectTransfer {
  active: boolean;
  direction: '' | 'send' | 'receive';
  label: string;
  doneFiles: number;
  totalFiles: number;
  progressPct: number;
  error: string;
}

export interface ShareRadioStatus {
  wifiEnabled: boolean;
  mobileDataOn: boolean;
  routerWifiOn: boolean;
  locationEnabled: boolean;
}

export interface ShareCompletedBatch {
  id: number;
  direction: 'send' | 'receive';
  atMs: number;
  files: ShareReceivedFile[];
}

export interface ShareServerStatus {
  running: boolean;
  port: number;
  primaryUrl: string;
  urls: string[];
  deviceId?: string;
  deviceName?: string;
  model?: string;
  radarCode?: string;
  scanningRadar?: boolean;
  peers?: SharePeer[];
  transfer?: ShareDirectTransfer;
  hotspot?: ShareHotspotInfo;
  radio?: ShareRadioStatus;
  lastConnectedPeer?: ShareConnectedPeer;
  lastCompleted?: ShareCompletedBatch;
  sharedFiles: ShareSharedFile[];
  receivedFiles: ShareReceivedFile[];
  bytesSent: number;
  bytesReceived: number;
  activeTransfers: number;
}

interface PhoneKhatiNativeGlobal {
  getHardwareSnapshot?: () => string;
  runNativeStorageBench?: (sizeMb: number) => string;
  runNativeRamBench?: (sizeMb: number) => string;
  getChargerTelemetry?: () => string;
  getNetworkLabSnapshot?: () => string;
  vibratePattern?: (mode: string) => boolean;
  getSecurityCheck?: () => string;
  getBiometricStatus?: () => string;
  triggerFingerprintTest?: () => void;
  getBiometricLastResult?: () => string;
  cancelFingerprintTest?: () => void;
  startShareServer?: () => boolean;
  stopShareServer?: () => void;
  getShareServerStatus?: () => string;
  openShareFilePicker?: () => boolean;
  removeSharedFile?: (id: number) => void;
  clearSharedFiles?: () => void;
  scanShareRadar?: () => void;
  setShareDeviceName?: (name: string) => void;
  connectSharePeer?: (ipOrUrl: string) => string;
  fetchPeerFiles?: (peerUrl: string) => string;
  sendFilesToPeer?: (peerUrl: string) => boolean;
  pullFileFromPeer?: (peerUrl: string, fileId: number, fileName: string) => boolean;
  startLocalHotspot?: () => boolean;
  stopLocalHotspot?: () => void;
  openHotspotSettings?: () => void;
  openWifiSettings?: () => void;
  openWifiPanel?: () => void;
  openTypedFilePicker?: (mimeType: string) => boolean;
  listInstalledApps?: () => string;
  addInstalledAppApk?: (packageName: string) => boolean;
  removeSharedByPackage?: (packageName: string) => void;
  getAppIconDataUrl?: (packageName: string) => string;
  startReceiveMode?: () => boolean;
  connectToHotspotWifi?: (ssid: string, password: string) => boolean;
  disconnectJoinedHotspot?: () => void;
  requestCameraPermission?: () => boolean;
  connectToHotspotWifiAndSend?: (ssid: string, password: string, autoSend: boolean) => boolean;
  requestAllSharePermissions?: () => boolean;
  getMissingPermissionsCount?: () => number;
  setKeepScreenOn?: (keepOn: boolean) => void;
  speak?: (text: string) => void;
  stopSpeak?: () => void;
  savePngReport?: (dataUrl: string, fileName: string) => boolean;
  saveJsonFile?: (jsonText: string, fileName: string) => boolean;
  shareText?: (title: string, text: string) => void;
}

declare global {
  interface Window {
    PhoneKhatiNative?: PhoneKhatiNativeGlobal;
  }
}

export function isRunningInNativeApk(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PhoneKhatiNative?.getHardwareSnapshot === 'function'
  );
}

export function readNativeHardwareSnapshot(): NativeHardwareSnapshot | null {
  if (!isRunningInNativeApk()) return null;
  try {
    const raw = window.PhoneKhatiNative!.getHardwareSnapshot!();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NativeHardwareSnapshot;
    if (!parsed || typeof parsed !== 'object') return null;
    return { ...parsed, isNativeApp: true };
  } catch {
    return null;
  }
}

export function nativeSpeak(text: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.speak === 'function') {
    try {
      window.PhoneKhatiNative.speak(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function nativeStopSpeak(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.stopSpeak === 'function') {
    try {
      window.PhoneKhatiNative.stopSpeak();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function nativeSavePng(dataUrl: string, fileName: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.savePngReport === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.savePngReport(dataUrl, fileName));
    } catch {
      return false;
    }
  }
  return false;
}

export function nativeSaveJson(jsonText: string, fileName: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.saveJsonFile === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.saveJsonFile(jsonText, fileName));
    } catch {
      return false;
    }
  }
  return false;
}

export function nativeShareText(title: string, text: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.shareText === 'function') {
    try {
      window.PhoneKhatiNative.shareText(title, text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function runNativeStorageBench(sizeMb: number): NativeStorageBenchResult | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.runNativeStorageBench === 'function') {
    try {
      const raw = window.PhoneKhatiNative.runNativeStorageBench(sizeMb);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as NativeStorageBenchResult;
      if (!parsed || typeof parsed.writeMbPerSec !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

export function runNativeRamBench(sizeMb: number): NativeRamBenchResult | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.runNativeRamBench === 'function') {
    try {
      const raw = window.PhoneKhatiNative.runNativeRamBench(sizeMb);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as NativeRamBenchResult;
      if (!parsed || typeof parsed.writeMbPerSec !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

export function readChargerTelemetry(): ChargerTelemetry | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getChargerTelemetry === 'function') {
    try {
      const raw = window.PhoneKhatiNative.getChargerTelemetry();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ChargerTelemetry;
      return typeof parsed?.voltageMv === 'number' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function readNetworkLabSnapshot(): NetworkLabSnapshot | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getNetworkLabSnapshot === 'function') {
    try {
      const raw = window.PhoneKhatiNative.getNetworkLabSnapshot();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as NetworkLabSnapshot;
      return typeof parsed?.activeTransport === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function nativeVibratePattern(mode: VibrateMode): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.vibratePattern === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.vibratePattern(mode));
    } catch {
      return false;
    }
  }
  return false;
}

export function readSecurityCheck(): SecurityCheckResult | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getSecurityCheck === 'function') {
    try {
      const raw = window.PhoneKhatiNative.getSecurityCheck();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SecurityCheckResult;
      return typeof parsed?.riskScore === 'number' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function readBiometricStatus(): BiometricStatus | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getBiometricStatus === 'function') {
    try {
      const raw = window.PhoneKhatiNative.getBiometricStatus();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as BiometricStatus;
      return typeof parsed?.hasFingerprintHardware === 'boolean' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function triggerFingerprintTest(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.triggerFingerprintTest === 'function') {
    try {
      window.PhoneKhatiNative.triggerFingerprintTest();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function readBiometricLastResult(): BiometricEvent | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getBiometricLastResult === 'function') {
    try {
      const raw = window.PhoneKhatiNative.getBiometricLastResult();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as BiometricEvent;
      return typeof parsed?.state === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function cancelFingerprintTest(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.cancelFingerprintTest === 'function') {
    try {
      window.PhoneKhatiNative.cancelFingerprintTest();
    } catch {
      // Safe ignore
    }
  }
}

export function startNativeShareServer(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.startShareServer === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.startShareServer());
    } catch {
      return false;
    }
  }
  return false;
}

export function stopNativeShareServer(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.stopShareServer === 'function') {
    try {
      window.PhoneKhatiNative.stopShareServer();
    } catch {
      // ignore
    }
  }
}

export function readShareServerStatus(): ShareServerStatus | null {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getShareServerStatus === 'function') {
    try {
      const raw = window.PhoneKhatiNative.getShareServerStatus();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ShareServerStatus;
      return typeof parsed?.running === 'boolean' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function openNativeShareFilePicker(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.openShareFilePicker === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.openShareFilePicker());
    } catch {
      return false;
    }
  }
  return false;
}

export function removeNativeSharedFile(id: number): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.removeSharedFile === 'function') {
    try {
      window.PhoneKhatiNative.removeSharedFile(id);
    } catch {
      // ignore
    }
  }
}

export function clearNativeSharedFiles(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.clearSharedFiles === 'function') {
    try {
      window.PhoneKhatiNative.clearSharedFiles();
    } catch {
      // ignore
    }
  }
}

export function triggerNativeRadarScan(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.scanShareRadar === 'function') {
    try {
      window.PhoneKhatiNative.scanShareRadar();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function setNativeShareDeviceName(name: string): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.setShareDeviceName === 'function') {
    try {
      window.PhoneKhatiNative.setShareDeviceName(name);
    } catch {
      // ignore
    }
  }
}

export function connectNativeSharePeer(ipOrUrl: string): { ok: boolean; url?: string; error?: string } {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.connectSharePeer === 'function') {
    try {
      const raw = window.PhoneKhatiNative.connectSharePeer(ipOrUrl);
      if (!raw) return { ok: false };
      return JSON.parse(raw) as { ok: boolean; url?: string; error?: string };
    } catch {
      return { ok: false };
    }
  }
  return { ok: false, error: 'Android APK প্রয়োজন' };
}

export function fetchNativePeerFiles(peerUrl: string): {
  ok: boolean;
  deviceName?: string;
  radarCode?: string;
  sharedFiles: ShareSharedFile[];
} {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.fetchPeerFiles === 'function') {
    try {
      const raw = window.PhoneKhatiNative.fetchPeerFiles(peerUrl);
      if (!raw) return { ok: false, sharedFiles: [] };
      const parsed = JSON.parse(raw) as {
        ok?: boolean;
        deviceName?: string;
        radarCode?: string;
        sharedFiles?: ShareSharedFile[];
      };
      return {
        ok: Boolean(parsed.ok),
        deviceName: parsed.deviceName,
        radarCode: parsed.radarCode,
        sharedFiles: Array.isArray(parsed.sharedFiles) ? parsed.sharedFiles : [],
      };
    } catch {
      return { ok: false, sharedFiles: [] };
    }
  }
  return { ok: false, sharedFiles: [] };
}

export function sendNativeFilesToPeer(peerUrl: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.sendFilesToPeer === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.sendFilesToPeer(peerUrl));
    } catch {
      return false;
    }
  }
  return false;
}

export function pullNativeFileFromPeer(peerUrl: string, fileId: number, fileName: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.pullFileFromPeer === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.pullFileFromPeer(peerUrl, fileId, fileName));
    } catch {
      return false;
    }
  }
  return false;
}

export function startNativeLocalHotspot(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.startLocalHotspot === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.startLocalHotspot());
    } catch {
      return false;
    }
  }
  return false;
}

export function stopNativeLocalHotspot(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.stopLocalHotspot === 'function') {
    try {
      window.PhoneKhatiNative.stopLocalHotspot();
    } catch {
      // ignore
    }
  }
}

export function openNativeHotspotSettings(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.openHotspotSettings === 'function') {
    try {
      window.PhoneKhatiNative.openHotspotSettings();
    } catch {
      // ignore
    }
  }
}

export function openNativeWifiSettings(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.openWifiSettings === 'function') {
    try {
      window.PhoneKhatiNative.openWifiSettings();
    } catch {
      // ignore
    }
  }
}

export function openNativeWifiPanel(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.openWifiPanel === 'function') {
    try {
      window.PhoneKhatiNative.openWifiPanel();
      return;
    } catch {
      // fallback below
    }
  }
  openNativeWifiSettings();
}

export function openNativeTypedFilePicker(mimeType: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.openTypedFilePicker === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.openTypedFilePicker(mimeType));
    } catch {
      return false;
    }
  }
  return false;
}

export function listNativeInstalledApps(): InstalledAppInfo[] {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.listInstalledApps === 'function') {
    try {
      const raw = window.PhoneKhatiNative.listInstalledApps();
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as InstalledAppInfo[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function addNativeInstalledAppApk(packageName: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.addInstalledAppApk === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.addInstalledAppApk(packageName));
    } catch {
      return false;
    }
  }
  return false;
}

export function removeNativeSharedByPackage(packageName: string): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.removeSharedByPackage === 'function') {
    try {
      window.PhoneKhatiNative.removeSharedByPackage(packageName);
    } catch {
      // ignore
    }
  }
}

export function getNativeAppIconDataUrl(packageName: string): string {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getAppIconDataUrl === 'function') {
    try {
      return window.PhoneKhatiNative.getAppIconDataUrl(packageName) || '';
    } catch {
      return '';
    }
  }
  return '';
}

export function startNativeReceiveMode(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.startReceiveMode === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.startReceiveMode());
    } catch {
      return false;
    }
  }
  return false;
}

export function connectNativeToHotspot(ssid: string, password: string): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.connectToHotspotWifi === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.connectToHotspotWifi(ssid, password));
    } catch {
      return false;
    }
  }
  return false;
}

export function disconnectNativeJoinedHotspot(): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.disconnectJoinedHotspot === 'function') {
    try {
      window.PhoneKhatiNative.disconnectJoinedHotspot();
    } catch {
      // ignore
    }
  }
}

export function requestNativeCameraPermission(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.requestCameraPermission === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.requestCameraPermission());
    } catch {
      return true;
    }
  }
  return true;
}

export function connectNativeToHotspotAndSend(ssid: string, password: string, autoSend: boolean): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.connectToHotspotWifiAndSend === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.connectToHotspotWifiAndSend(ssid, password, autoSend));
    } catch {
      return false;
    }
  }
  return connectNativeToHotspot(ssid, password);
}

export function requestNativeAllSharePermissions(): boolean {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.requestAllSharePermissions === 'function') {
    try {
      return Boolean(window.PhoneKhatiNative.requestAllSharePermissions());
    } catch {
      return true;
    }
  }
  return true;
}

export function getNativeMissingPermissionsCount(): number {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.getMissingPermissionsCount === 'function') {
    try {
      const n = Number(window.PhoneKhatiNative.getMissingPermissionsCount());
      return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

export function setNativeKeepScreenOn(keepOn: boolean): void {
  if (typeof window !== 'undefined' && typeof window.PhoneKhatiNative?.setKeepScreenOn === 'function') {
    try {
      window.PhoneKhatiNative.setKeepScreenOn(keepOn);
    } catch {
      // ignore
    }
  }
}
