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

interface PhoneKhatiNativeGlobal {
  getHardwareSnapshot?: () => string;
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
