import { DeviceInfo, SavedReport, TestId, TestResult, TestStatus } from '../types';

export const TEST_META: Array<{
  id: TestId;
  order: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  modeLabel: string;
  mode: 'auto' | 'hybrid' | 'manual';
  weight: number;
}> = [
  {
    id: 'memory_storage',
    order: '01',
    title: 'র‍্যাম ও স্টোরেজ (eMMC/UFS) অ্যান্টি-ফেক টেস্ট',
    shortTitle: 'RAM/ROM',
    subtitle: 'বাইট-প্যাটার্ন রাইট/রিড হ্যাশ চেক, MB/s স্পিড ও RAM বিট-ফ্লিপ পরীক্ষা',
    modeLabel: 'সম্পূর্ণ অটো',
    mode: 'auto',
    weight: 20,
  },
  {
    id: 'audio_loopback',
    order: '02',
    title: 'অটো স্পিকার ও মাইক লুপব্যাক',
    shortTitle: 'অডিও',
    subtitle: 'ফোন নিজেই নির্দিষ্ট টোন বাজিয়ে মাইকে শুনে FFT বিশ্লেষণ করবে',
    modeLabel: 'অটো + মানুষ',
    mode: 'hybrid',
    weight: 18,
  },
  {
    id: 'touch_grid',
    order: '03',
    title: 'টাচ স্ক্রিন গ্রিড পরীক্ষা',
    shortTitle: 'টাচ',
    subtitle: 'পুরো স্ক্রিনে আঙুল ঘুরিয়ে ডেড জোন ও মাল্টি-টাচ শনাক্ত',
    modeLabel: 'অটো ট্র্যাক',
    mode: 'auto',
    weight: 14,
  },
  {
    id: 'display_color',
    order: '04',
    title: 'ডিসপ্লে ও ডেড পিক্সেল',
    shortTitle: 'ডিসপ্লে',
    subtitle: 'লাল, সবুজ, নীল, সাদা ও কালো স্ক্রিনে দাগ বা বার্ন-ইন পরীক্ষা',
    modeLabel: 'মানুষ নিশ্চিত',
    mode: 'manual',
    weight: 12,
  },
  {
    id: 'camera_optics',
    order: '05',
    title: 'ক্যামেরা ও শার্পনেস স্ক্যান',
    shortTitle: 'ক্যামেরা',
    subtitle: 'ফ্রন্ট/ব্যাক ক্যামেরার রেজোলিউশন ও এজ-কন্ট্রাস্ট ফোকাস যাচাই',
    modeLabel: 'অটো + মানুষ',
    mode: 'hybrid',
    weight: 12,
  },
  {
    id: 'motion_sensors',
    order: '06',
    title: 'সেন্সর ও ভাইব্রেশন মোটর',
    shortTitle: 'সেন্সর',
    subtitle: 'জাইরোস্কোপ, এক্সেলেরোমিটার রিয়েল-টাইম হরাইজন ও ভাইব্রেশন পিং',
    modeLabel: 'অটো ট্র্যাক',
    mode: 'auto',
    weight: 8,
  },
  {
    id: 'battery_power',
    order: '07',
    title: 'ব্যাটারি ও চার্জিং অবস্থা',
    shortTitle: 'ব্যাটারি',
    subtitle: 'চার্জ লেভেল, চার্জিং স্ট্যাটাস ও সিস্টেম সাপোর্ট রিডিং',
    modeLabel: 'অটো রিড',
    mode: 'auto',
    weight: 8,
  },
  {
    id: 'physical_check',
    order: '08',
    title: 'বাইরের বডি ও IMEI চেকলিস্ট',
    shortTitle: 'ফিজিক্যাল',
    subtitle: 'স্ক্রু, পোর্ট, লেন্স, রসিদ এবং IMEI চেকসাম যাচাই',
    modeLabel: 'মানুষ নিশ্চিত',
    mode: 'manual',
    weight: 8,
  },
];

export function createInitialResults(): Record<TestId, TestResult> {
  const now = new Date().toISOString();
  return TEST_META.reduce((acc, item) => {
    acc[item.id] = {
      id: item.id,
      status: TestStatus.PENDING,
      score: 0,
      mode: item.mode,
      summary: 'এখনো পরীক্ষা করা হয়নি',
      updatedAt: now,
    };
    return acc;
  }, {} as Record<TestId, TestResult>);
}

export function detectDeviceInfo(): DeviceInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let platform = 'অজানা ডিভাইস';
  if (/Android/i.test(ua)) platform = 'Android';
  else if (/iPhone/i.test(ua)) platform = 'iPhone (iOS)';
  else if (/iPad/i.test(ua)) platform = 'iPadOS';
  else if (/Windows/i.test(ua)) platform = 'Windows';
  else if (/Mac OS X/i.test(ua)) platform = 'macOS';
  else if (/Linux/i.test(ua)) platform = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const nav = navigator as Navigator & { deviceMemory?: number };
  const screenText =
    typeof window !== 'undefined'
      ? `${window.screen.width}×${window.screen.height}`
      : '—';
  const dpr = typeof window !== 'undefined' ? `${window.devicePixelRatio.toFixed(1)}x` : '1.0x';
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? `${navigator.hardwareConcurrency} Core`
    : 'সীমাবদ্ধ';
  const memory = nav?.deviceMemory ? `~${nav.deviceMemory} GB` : 'সীমাবদ্ধ';

  return {
    platform,
    browser,
    screen: screenText,
    dpr,
    touchPoints,
    cores,
    memory,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    label: `${platform} · ${browser}`,
  };
}

export function computeWeightedScore(results: Record<TestId, TestResult>): {
  score: number;
  testedCount: number;
  passedCount: number;
  warnCount: number;
  failCount: number;
  totalWeightTested: number;
} {
  let weightedSum = 0;
  let totalWeightTested = 0;
  let testedCount = 0;
  let passedCount = 0;
  let warnCount = 0;
  let failCount = 0;

  for (const meta of TEST_META) {
    const r = results[meta.id];
    if (!r || r.status === TestStatus.PENDING) continue;
    testedCount += 1;
    totalWeightTested += meta.weight;
    weightedSum += (r.score / 100) * meta.weight;
    if (r.status === TestStatus.PASS) passedCount += 1;
    else if (r.status === TestStatus.WARN || r.status === TestStatus.MANUAL) warnCount += 1;
    else if (r.status === TestStatus.FAIL) failCount += 1;
  }

  const score = totalWeightTested > 0 ? Math.round((weightedSum / totalWeightTested) * 100) : 0;
  return { score, testedCount, passedCount, warnCount, failCount, totalWeightTested };
}

export function validateImeiLuhn(raw: string): { valid: boolean; digits: string; reason: string } {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return { valid: false, digits, reason: 'IMEI খালি' };
  if (digits.length !== 15) {
    return { valid: false, digits, reason: `১৫ ডিজিট দরকার (এখন ${digits.length}টি)` };
  }
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let n = parseInt(digits[i], 10);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  const valid = sum % 10 === 0;
  return {
    valid,
    digits,
    reason: valid
      ? 'Luhn চেকসাম বৈধ (BTRC/অফিসিয়াল রেজিস্ট্রেশন আলাদাভাবে যাচাই করুন)'
      : 'Luhn চেকসাম মিলেনি — IMEI নম্বরটি আবার দেখুন',
  };
}

export function makeReportId(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = (hash >>> 0).toString(36).toUpperCase().padStart(7, '0');
  return `PK-${code.slice(0, 4)}-${code.slice(4, 7)}`;
}

export function makeChecksum(payload: string): string {
  let h1 = 0xdeadbeef ^ payload.length;
  let h2 = 0x41c6ce57 ^ payload.length;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function encodeReportForUrl(report: SavedReport): string {
  const compact = {
    i: report.id,
    t: report.createdAt,
    d: report.deviceLabel,
    m: report.imei || '',
    s: report.overallScore,
    p: report.passedCount,
    n: report.testedCount,
    sh: report.shopName || '',
    v: report.verifiedShop ? 1 : 0,
    c: report.checksum,
    r: Object.fromEntries(
      TEST_META.map((meta) => [
        meta.id,
        [report.results[meta.id].status, report.results[meta.id].score],
      ])
    ),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeReportFromHash(hashValue: string): SavedReport | null {
  try {
    const match = hashValue.match(/verify=([A-Za-z0-9\-_]+)/);
    if (!match) return null;
    let b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = JSON.parse(new TextDecoder().decode(bytes));
    const results = createInitialResults();
    for (const meta of TEST_META) {
      const entry = json.r?.[meta.id];
      if (Array.isArray(entry)) {
        results[meta.id] = {
          id: meta.id,
          status: entry[0] as TestStatus,
          score: Number(entry[1]) || 0,
          mode: meta.mode,
          summary: statusLabelBn(entry[0] as TestStatus),
          updatedAt: json.t || new Date().toISOString(),
        };
      }
    }
    return {
      id: String(json.i || 'PK-SCAN'),
      createdAt: String(json.t || new Date().toISOString()),
      deviceLabel: String(json.d || 'যাচাইকৃত ডিভাইস'),
      imei: json.m ? String(json.m) : undefined,
      shopName: json.sh ? String(json.sh) : undefined,
      verifiedShop: Boolean(json.v),
      overallScore: Number(json.s) || 0,
      passedCount: Number(json.p) || 0,
      testedCount: Number(json.n) || 0,
      results,
      checksum: String(json.c || '00000000'),
      planAtScan: json.v ? 'shop' : 'free',
    };
  } catch {
    return null;
  }
}

export function statusLabelBn(status: TestStatus): string {
  switch (status) {
    case TestStatus.PASS:
      return 'পাস';
    case TestStatus.WARN:
      return 'সতর্কতা';
    case TestStatus.FAIL:
      return 'সমস্যা';
    case TestStatus.MANUAL:
      return 'ম্যানুয়াল চেক';
    default:
      return 'অপেক্ষমাণ';
  }
}

export function statusTextColor(status: TestStatus): string {
  switch (status) {
    case TestStatus.PASS:
      return 'text-emerald-400';
    case TestStatus.WARN:
      return 'text-amber-400';
    case TestStatus.FAIL:
      return 'text-rose-400';
    case TestStatus.MANUAL:
      return 'text-cyan-300';
    default:
      return 'text-slate-400';
  }
}

export function statusGlyph(status: TestStatus): string {
  switch (status) {
    case TestStatus.PASS:
      return '✓';
    case TestStatus.WARN:
      return '▲';
    case TestStatus.FAIL:
      return '✕';
    case TestStatus.MANUAL:
      return '◎';
    default:
      return '○';
  }
}

export function playRoboticCue(type: 'tap' | 'pass' | 'scan' | 'warn', enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;

    if (type === 'tap') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.045);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (type === 'scan') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.14);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (type === 'pass') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(990, now + 0.08);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.linearRampToValueAtTime(220, now + 0.18);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.22);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 320);
  } catch {
    // Audio feedback is optional
  }
}

export function formatDateTimeBn(iso: string): string {
  try {
    return new Date(iso).toLocaleString('bn-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
