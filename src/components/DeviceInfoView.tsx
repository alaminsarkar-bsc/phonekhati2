import { useEffect, useState } from 'react';
import {
  Cpu,
  RefreshCw,
  Copy,
  Check,
  Download,
  Lock,
  Smartphone,
  Activity,
} from 'lucide-react';
import {
  DeepDeviceReport,
  collectDeepDeviceInfo,
  measureRefreshRate,
} from '../utils/deepDeviceInfo';
import {
  NativeHardwareSnapshot,
  nativeSaveJson,
  readNativeHardwareSnapshot,
} from '../utils/nativeBridge';

const LOCKED_HARDWARE_SPECS = [
  { name: 'NAND ব্যাড-ব্লক ও SMART লাইফটাইম (০–১০০%)', reason: 'রুট ছাড়া Android OS/SELinux কার্নেল ব্লক রেজিস্টার লক রাখে' },
  { name: 'IMEI 1/2 ও মাদারবোর্ড সিরিয়াল নম্বর', reason: 'Android 10+ নিরাপত্তায় সাধারণ অ্যাপ IMEI পড়তে পারে না' },
  { name: 'eMMC/UFS কাঁচা চিপ মডেল ও CID (কিছু ফোনে)', reason: 'অনেক ডিভাইসে SELinux পলিসি sysfs/mmc ফাইল ব্লক করে রাখে' },
  { name: 'ব্যাটারি সাইকেল কাউন্ট (OEM চিপ ডেটা)', reason: 'সব Android নির্মাতা সাইকেল রেজিস্টার পাবলিক API-তে দেয় না' },
  { name: 'ক্যামেরা সেন্সর ডাই মডেল (Sony IMX / JN1)', reason: 'Camera2 API শুধু লেন্স সংখ্যা, ফোকাল লেংথ ও রেজোলিউশন দেয়' },
  { name: 'Bootloader লক / Knox / হার্ডওয়্যার ট্রাস্ট ফ্ল্যাগ', reason: 'OS সিকিউরিটি ফ্ল্যাগ সিস্টেম/রুট লেভেলে সীমাবদ্ধ' },
];

const DIALER_CODES = [
  { code: '*#06#', brand: 'সকল ফোন', purpose: 'আসল IMEI 1/2 ও সিরিয়াল নম্বর দেখা' },
  { code: '*#*#4636#*#*', brand: 'Android (বেশিরভাগ)', purpose: 'ব্যাটারি, নেটওয়ার্ক, Wi-Fi ও ফোন তথ্য মেনু' },
  { code: '*#0*#', brand: 'Samsung', purpose: 'অফিসিয়াল হার্ডওয়্যার সার্ভিস টেস্ট (ডিসপ্লে, সেন্সর, টাচ)' },
  { code: '*#*#6484#*#*', brand: 'Xiaomi / Redmi / POCO', purpose: 'CIT হার্ডওয়্যার ডায়াগনস্টিক মেনু' },
  { code: '*#899#', brand: 'OPPO / Realme / OnePlus', purpose: 'ইঞ্জিনিয়ার মোড ও হার্ডওয়্যার/eMMC টেস্ট' },
  { code: '*#*#2846579#*#*', brand: 'Huawei / Honor', purpose: 'প্রজেক্ট মেনু ও হার্ডওয়্যার তথ্য' },
];

const NATIVE_TOOLS = [
  { name: 'Device Info HW', use: 'eMMC/UFS মডেল, ক্যামেরা সেন্সর, ডিসপ্লে প্যানেল, PMIC ও ব্যাটারি তথ্য' },
  { name: 'AIDA64', use: 'SoC কোর স্পিড, RAM ধরন, তাপমাত্রা ও বিস্তারিত সফটওয়্যার বিল্ড' },
  { name: 'AndroBench / CPDT', use: 'eMMC/UFS সিকোয়েন্সিয়াল ও র‍্যান্ডম স্পিড (UFS 2.2/3.1 বনাম ফেক যাচাই)' },
  { name: 'A1 SD Bench / F3', use: 'সম্পূর্ণ খালি স্টোরেজ ভরে আসল ৪GB/৮GB/১২৮GB স্পুফ শনাক্ত' },
];

export function DeviceInfoView() {
  const [report, setReport] = useState<DeepDeviceReport | null>(null);
  const [nativeInfo, setNativeInfo] = useState<NativeHardwareSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshHz, setRefreshHz] = useState<number | null>(null);
  const [measuringHz, setMeasuringHz] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setNativeInfo(readNativeHardwareSnapshot());
    const data = await collectDeepDeviceInfo();
    setReport(data);
    setLoading(false);
  };

  const runHzCheck = async () => {
    setMeasuringHz(true);
    const hz = await measureRefreshRate(1000);
    setRefreshHz(hz);
    setMeasuringHz(false);
  };

  useEffect(() => {
    loadAll();
    runHzCheck();
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Safe ignore
    }
  };

  const exportJson = () => {
    if (!report) return;
    const payload = { ...report, measuredRefreshHz: refreshHz, nativeAndroid: nativeInfo };
    const jsonText = JSON.stringify(payload, null, 2);
    const fileName = `PhoneKhati-Specs-${Date.now()}.json`;
    if (nativeSaveJson(jsonText, fileName)) {
      return;
    }
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyAllSpecsText = async () => {
    if (!report) return;
    const lines: string[] = [
      'ফোন খাঁটি — ডিভাইস স্পেকস রিপোর্ট',
      `রিফ্রেশ রেট (মাপা): ${refreshHz ? refreshHz + ' Hz' : 'অজানা'}`,
      '',
    ];
    for (const sec of report.sections) {
      lines.push(`[ ${sec.title} ]`);
      for (const r of sec.rows) lines.push(`${r.label}: ${r.value}`);
      lines.push('');
    }
    lines.push(`Raw User-Agent: ${report.rawUserAgent}`);
    await copyText('all_specs', lines.join('\n'));
  };

  return (
    <div className="space-y-8">
      {/* Compact Native App Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-50">
          ডিভাইস ইনফো
        </h2>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              loadAll();
              runHzCheck();
            }}
            disabled={loading}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-[#0C121B] px-3.5 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            রিফ্রেশ
          </button>
          <button
            type="button"
            onClick={copyAllSpecsText}
            disabled={!report}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-[#0C121B] px-3.5 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            {copiedKey === 'all_specs' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedKey === 'all_specs' ? 'কপি হয়েছে' : 'সব কপি'}
          </button>
          <button
            type="button"
            onClick={exportJson}
            disabled={!report}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3.5 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            JSON সেভ
          </button>
        </div>
      </div>

      {/* Native Android Bridge Live Panel (auto-activates inside GitHub-built APK) */}
      {nativeInfo ? (
        <section className="rounded-2xl border border-emerald-500/40 bg-[#081512] overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-emerald-300">
                ✓ নেটিভ Android APK হার্ডওয়্যার ডেটা (সক্রিয়)
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {nativeInfo.manufacturer} {nativeInfo.model} · Android {nativeInfo.androidVersion} (API {nativeInfo.sdkInt}) · সিকিউরিটি প্যাচ {nativeInfo.securityPatch}
              </p>
            </div>
            <span className="font-mono text-xs text-emerald-300">
              {nativeInfo.sensors.length} সেন্সর · {nativeInfo.cameraCount} ক্যামেরা
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-800/60">
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">SoC / বোর্ড / হার্ডওয়্যার</div>
              <div className="font-mono text-xs sm:text-sm text-slate-100 mt-1">
                {nativeInfo.socModel} · {nativeInfo.board}
              </div>
            </div>
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">আসল মোট / ফ্রি RAM</div>
              <div className="font-mono tabular-nums text-xs sm:text-sm text-cyan-300 mt-1">
                {(nativeInfo.ramTotalMb / 1024).toFixed(2)} GB / {(nativeInfo.ramAvailMb / 1024).toFixed(2)} GB ফ্রি
              </div>
            </div>
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">আসল মোট / ফ্রি স্টোরেজ</div>
              <div className="font-mono tabular-nums text-xs sm:text-sm text-cyan-300 mt-1">
                {nativeInfo.storageTotalGb} GB / {nativeInfo.storageFreeGb} GB ফ্রি
              </div>
            </div>
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">স্টোরেজ বাস টাইপ (UFS / eMMC) ও কন্ট্রোলার</div>
              <div className="font-mono text-xs sm:text-sm text-cyan-300 mt-1 break-all">
                {nativeInfo.storageBusType || 'অজানা'}
                {nativeInfo.storageBootDevice && !nativeInfo.storageBootDevice.startsWith('SELinux')
                  ? ` · ${nativeInfo.storageBootDevice}`
                  : ''}
              </div>
            </div>
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">eMMC / UFS মডেল, ভেন্ডর ও ভার্সন</div>
              <div className="font-mono text-xs text-slate-100 mt-1 break-all">
                {nativeInfo.emmcOrUfsModel}
                {nativeInfo.storageVendor && !nativeInfo.storageVendor.startsWith('SELinux')
                  ? ` · ${nativeInfo.storageVendor}`
                  : ''}
                {nativeInfo.storageRev && !nativeInfo.storageRev.startsWith('SELinux')
                  ? ` · v${nativeInfo.storageRev}`
                  : ''}
                {nativeInfo.emmcCid && !nativeInfo.emmcCid.startsWith('SELinux')
                  ? ` · CID: ${nativeInfo.emmcCid}`
                  : ''}
              </div>
            </div>
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">ব্যাটারি তাপমাত্রা / ভোল্টেজ / হেলথ</div>
              <div className="font-mono tabular-nums text-xs sm:text-sm text-emerald-300 mt-1">
                {nativeInfo.batteryTempC}°C · {nativeInfo.batteryVoltageMv} mV · {nativeInfo.batteryHealth}
              </div>
            </div>
            <div className="bg-[#0C121B] px-5 py-3.5">
              <div className="text-[11px] text-slate-400">সাপোর্টেড রিফ্রেশ রেট (Hz)</div>
              <div className="font-mono tabular-nums text-xs sm:text-sm text-slate-100 mt-1">
                {nativeInfo.displayModesHz.length
                  ? nativeInfo.displayModesHz.map((h) => `${h}Hz`).join(' / ')
                  : '—'}
              </div>
            </div>
          </div>

          {nativeInfo.sensors.length > 0 && (
            <div className="p-5 border-t border-slate-800/80 bg-[#0A1018] space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-200">
                শনাক্তকৃত ফিজিক্যাল সেন্সর চিপ ({nativeInfo.sensors.length} টি)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                {nativeInfo.sensors.map((s, idx) => (
                  <div
                    key={`${s.name}-${idx}`}
                    className="rounded-lg border border-slate-800 bg-[#070C14] px-3 py-2 text-[11px]"
                  >
                    <div className="font-mono text-slate-100 truncate">{s.name}</div>
                    <div className="text-slate-400 truncate">
                      {s.vendor} {s.powerMa !== undefined ? `· ${s.powerMa} mA` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 px-4 py-3 text-xs text-cyan-100 leading-relaxed">
          <strong className="text-cyan-300">প্রিভিউ মোড:</strong> Android APK-তে ইনস্টল করা হলে আসল মোট RAM, স্টোরেজ, UFS/eMMC বাস টাইপ, ব্যাটারি তাপমাত্রা/ভোল্টেজ ও ফিজিক্যাল সেন্সর চিপের তালিকা স্বয়ংক্রিয়ভাবে এখানে চালু হবে।
        </div>
      )}

      {/* Top 4-Metric Hardware Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
          <div className="text-[11px] text-slate-400">মডেল (OS রিপোর্ট)</div>
          <div className="font-mono text-sm sm:text-base font-semibold text-slate-100 mt-1 truncate">
            {nativeInfo ? `${nativeInfo.brand} ${nativeInfo.model}` : report?.phoneModel || '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
          <div className="text-[11px] text-slate-400">OS ভার্সন</div>
          <div className="font-mono tabular-nums text-sm sm:text-base font-semibold text-slate-100 mt-1 truncate">
            {report?.osVersion || '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C121B] p-4">
          <div className="text-[11px] text-slate-400">GPU চিপসেট</div>
          <div className="font-mono text-xs sm:text-sm font-semibold text-cyan-300 mt-1 truncate">
            {report?.gpuRenderer || '—'}
          </div>
        </div>
        <button
          type="button"
          onClick={runHzCheck}
          className="rounded-xl border border-cyan-500/35 bg-[#0C1724] p-4 text-left hover:border-cyan-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-cyan-300">
            <span>ডিসপ্লে রিফ্রেশ রেট</span>
            <Activity className="w-3.5 h-3.5" />
          </div>
          <div className="font-mono tabular-nums text-lg font-bold text-slate-50 mt-0.5">
            {measuringHz ? 'মাপছে...' : refreshHz ? `${refreshHz} Hz` : '—'}
          </div>
        </button>
      </div>

      {/* All Real Detected Spec Sections */}
      {loading && !report ? (
        <div className="rounded-2xl border border-slate-800 bg-[#0C121B] p-10 text-center text-sm text-slate-400">
          ডিভাইসের সব হার্ডওয়্যার ও সফটওয়্যার তথ্য পড়া হচ্ছে...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {report?.sections.map((section) => (
            <section
              key={section.id}
              className="rounded-2xl border border-slate-800 bg-[#0C121B] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-800/90 bg-[#080D16]">
                <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                  {section.title}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">{section.subtitle}</p>
              </div>
              <dl className="divide-y divide-slate-800/70">
                {section.rows.map((row) => (
                  <div
                    key={row.label}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
                  >
                    <dt className="text-xs text-slate-400 shrink-0">{row.label}</dt>
                    <dd
                      className={`text-xs sm:text-sm text-slate-100 sm:text-right break-words ${
                        row.mono ? 'font-mono tabular-nums' : 'font-medium'
                      }`}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}

      {/* Hardware API Capability & Codec Matrices */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0C121B] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800/90 bg-[#080D16] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                  সেন্সর ও হার্ডওয়্যার API সাপোর্ট
                </h3>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {report.capabilities.filter((c) => c.supported).length}/{report.capabilities.length} সক্রিয়
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-slate-800/60 p-3 gap-2">
              {report.capabilities.map((cap) => (
                <div
                  key={cap.name}
                  className="rounded-lg border border-slate-800/70 bg-[#080D16] px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-slate-200 truncate">{cap.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{cap.detail}</div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                      cap.supported ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {cap.supported ? '✓ আছে' : '✕ নেই'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0C121B] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800/90 bg-[#080D16]">
              <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                ভিডিও ও অডিও কোডেক ডিকোডার
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">ডিভাইস হার্ডওয়্যার ডিকোডার সক্ষমতা</p>
            </div>
            <div className="divide-y divide-slate-800/70">
              {report.codecs.map((c) => (
                <div
                  key={c.codec}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono text-slate-100">{c.codec}</div>
                    <div className="text-[11px] text-slate-500">{c.type}</div>
                  </div>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      c.status === 'পূর্ণ সাপোর্ট'
                        ? 'text-emerald-400'
                        : c.status === 'সম্ভাব্য'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Honest OS-Locked Section: eMMC Model, Chip Serial, IMEI, Battery Cycles */}
      <section className="rounded-2xl border border-amber-500/30 bg-[#0C121B] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/90 bg-amber-950/15 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Android OS / SELinux নিরাপত্তায় লক থাকা তথ্য (সততা তালিকা)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              রুট ছাড়া কোনো সাধারণ Android অ্যাপ নিচের সিস্টেম রেজিস্টারগুলো সরাসরি পড়তে পারে না। প্রয়োজনে নিচের অফিসিয়াল সার্ভিস ডায়াল কোড ব্যবহার করুন।
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 gap-px bg-slate-800/50">
          {LOCKED_HARDWARE_SPECS.map((item) => (
            <div key={item.name} className="bg-[#0C121B] px-5 py-3.5 space-y-0.5">
              <div className="text-xs sm:text-sm font-medium text-slate-200">{item.name}</div>
              <div className="text-[11px] text-slate-400">{item.reason}</div>
            </div>
          ))}
        </div>

        {/* One-tap Copyable Technician Dialer Codes */}
        <div className="p-5 border-t border-slate-800/90 space-y-4">
          <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-cyan-400" />
            টেকনিশিয়ান সার্ভিস কোড (কপি করে ডায়ালারে পেস্ট করুন)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {DIALER_CODES.map((d) => (
              <div
                key={d.code}
                className="rounded-xl border border-slate-800 bg-[#080D16] p-3.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-mono text-sm font-bold text-cyan-300">{d.code}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{d.brand}</div>
                  <div className="text-xs text-slate-300 mt-1 leading-snug">{d.purpose}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(d.code, d.code)}
                  aria-label={`${d.code} কপি করুন`}
                  className="min-w-[34px] min-h-[34px] rounded-lg border border-slate-700 hover:border-cyan-500/50 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
                >
                  {copiedKey === d.code ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>

          <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {NATIVE_TOOLS.map((t) => (
              <div
                key={t.name}
                className="rounded-lg border border-slate-800/80 bg-[#080D16] px-4 py-3 text-xs"
              >
                <div className="font-semibold text-slate-100">{t.name} (Play Store)</div>
                <div className="text-slate-400 mt-0.5">{t.use}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Raw User Agent */}
      {report && (
        <section className="rounded-xl border border-slate-800 bg-[#080D16] px-4 py-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Raw User-Agent স্ট্রিং</span>
            <button
              type="button"
              onClick={() => copyText('ua', report.rawUserAgent)}
              className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              {copiedKey === 'ua' ? 'কপি হয়েছে' : 'কপি'}
            </button>
          </div>
          <p className="font-mono text-[11px] text-slate-300 break-all leading-relaxed">
            {report.rawUserAgent}
          </p>
        </section>
      )}
    </div>
  );
}
