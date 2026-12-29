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
