export enum TestStatus {
  PENDING = 'pending',
  PASS = 'pass',
  WARN = 'warn',
  FAIL = 'fail',
  MANUAL = 'manual',
}

export type TestId =
  | 'memory_storage'
  | 'audio_loopback'
  | 'touch_grid'
  | 'display_color'
  | 'camera_optics'
  | 'motion_sensors'
  | 'battery_power'
  | 'physical_check';

export interface TestResult {
  id: TestId;
  status: TestStatus;
  score: number; // 0-100 for this module
  mode: 'auto' | 'hybrid' | 'manual';
  summary: string;
  metrics?: Record<string, string>;
  updatedAt: string;
}

export interface DeviceInfo {
  platform: string;
  browser: string;
  screen: string;
  dpr: string;
  touchPoints: number;
  cores: string;
  memory: string;
  online: boolean;
  label: string;
}

export type PlanTier = 'free' | 'pro' | 'shop';

export interface AdConfig {
  enabled: boolean;
  adsenseClientId: string;
  adsenseSlotId: string;
  admobBannerUnitId: string;
  mode: 'preview' | 'adsense';
}

export interface SavedReport {
  id: string;
  createdAt: string;
  deviceLabel: string;
  imei?: string;
  shopName?: string;
  verifiedShop?: boolean;
  overallScore: number;
  passedCount: number;
  testedCount: number;
  results: Record<TestId, TestResult>;
  checksum: string;
  planAtScan: PlanTier;
}

export type AppTab = 'scan' | 'lab' | 'share' | 'info' | 'report' | 'plans' | 'monetize';
