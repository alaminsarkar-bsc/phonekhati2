import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Download,
  Copy,
  Check,
  ShieldCheck,
  History,
  Trash2,
  X,
  RotateCcw,
} from 'lucide-react';
import {
  AdConfig,
  PlanTier,
  SavedReport,
  TestId,
  TestResult,
} from '../types';
import {
  TEST_META,
  computeWeightedScore,
  encodeReportForUrl,
  formatDateTimeBn,
  makeChecksum,
  makeReportId,
  statusGlyph,
  statusLabelBn,
  statusTextColor,
} from '../utils/diagnostics';
import { nativeSavePng, nativeShareText } from '../utils/nativeBridge';
import { AdSlot } from './AdSlot';

interface ReportCardViewProps {
  results: Record<TestId, TestResult>;
  deviceLabel: string;
  imei: string;
  plan: PlanTier;
  shopName: string;
  adConfig: AdConfig;
  history: SavedReport[];
  verifiedIncoming: SavedReport | null;
  onClearVerified: () => void;
  onSaveSnapshot: (report: SavedReport) => void;
  onDeleteHistory: (id: string) => void;
  onGoToPlans: () => void;
  onGoToScan: () => void;
}

export function ReportCardView({
  results,
  deviceLabel,
  imei,
  plan,
  shopName,
  adConfig,
  history,
  verifiedIncoming,
  onClearVerified,
  onSaveSnapshot,
  onDeleteHistory,
  onGoToPlans,
  onGoToScan,
}: ReportCardViewProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [pngSavedMsg, setPngSavedMsg] = useState('');
  const [selectedReport, setSelectedReport] = useState<SavedReport | null>(null);

  const summary = computeWeightedScore(results);

  const buildCurrentReport = (): SavedReport => {
    const createdAt = new Date().toISOString();
    const rawCore = `${deviceLabel}|${imei}|${summary.score}|${summary.testedCount}|${createdAt.slice(0, 16)}`;
    return {
      id: makeReportId(rawCore),
      createdAt,
      deviceLabel,
      imei: imei.trim() || undefined,
      shopName: plan === 'shop' && shopName.trim() ? shopName.trim() : undefined,
      verifiedShop: plan === 'shop' && Boolean(shopName.trim()),
      overallScore: summary.score,
      passedCount: summary.passedCount,
      testedCount: summary.testedCount,
      results,
      checksum: makeChecksum(rawCore),
      planAtScan: plan,
    };
  };

  const activeReport: SavedReport = verifiedIncoming || selectedReport || buildCurrentReport();
  const isExternalVerified = Boolean(verifiedIncoming);

  useEffect(() => {
    const encoded = encodeReportForUrl(activeReport);
    const base = window.location.origin + window.location.pathname;
    const url = `${base}#verify=${encoded}`;
    QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#060A10', light: '#F8FAFC' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [activeReport.id, activeReport.overallScore, activeReport.testedCount, activeReport.shopName, activeReport.imei]);

  const copyShareText = async () => {
    const encoded = encodeReportForUrl(activeReport);
    const base = window.location.origin + window.location.pathname;
    const url = `${base}#verify=${encoded}`;
    const text = `ফোন খাঁটি রিপোর্ট (${activeReport.id})\nডিভাইস: ${activeReport.deviceLabel}\nস্কোর: ${activeReport.overallScore}/100 (${activeReport.passedCount}/${activeReport.testedCount} পাস)\nযাচাই লিংক: ${url}`;
    if (nativeShareText(`ফোন খাঁটি রিপোর্ট ${activeReport.id}`, text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const saveToHistory = () => {
    const snap = buildCurrentReport();
    onSaveSnapshot(snap);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const downloadPngCard = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 1248;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = '#060A10';
    ctx.fillRect(0, 0, 960, 1248);

    // Outer frame
    ctx.strokeStyle = 'rgba(34,211,238,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 888, 1176);

    // Header
    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 24px "Chakra Petch", sans-serif';
    ctx.fillText('PHONEKHATI · ফোন খাঁটি ডিজিটাল হেলথ রিপোর্ট', 72, 102);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '18px monospace';
    ctx.fillText(`ID: ${activeReport.id}  |  CHECKSUM: ${activeReport.checksum}`, 72, 138);

    // Score block
    ctx.fillStyle = '#0C121B';
    ctx.fillRect(72, 174, 816, 170);
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.strokeRect(72, 174, 816, 170);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 78px monospace';
    ctx.fillText(`${activeReport.overallScore}/100`, 108, 274);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '24px sans-serif';
    ctx.fillText(activeReport.deviceLabel, 430, 232);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '20px sans-serif';
    ctx.fillText(
      `পরীক্ষিত: ${activeReport.testedCount}/${TEST_META.length} · পাস: ${activeReport.passedCount}`,
      430,
      272
    );
    if (activeReport.shopName) {
      ctx.fillStyle = '#34D399';
      ctx.font = '20px sans-serif';
      ctx.fillText(`ভেরিফায়েড শপ: ${activeReport.shopName}`, 430, 310);
    }

    // Divider rows
    let y = 404;
    ctx.font = '22px sans-serif';
    for (const meta of TEST_META) {
      const r = activeReport.results[meta.id];
      ctx.fillStyle = '#0C121B';
      ctx.fillRect(72, y - 34, 816, 56);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(`${meta.order}. ${meta.title}`, 96, y + 2);
      ctx.fillStyle =
        r.status === 'pass'
          ? '#34D399'
          : r.status === 'fail'
          ? '#FB7185'
          : r.status === 'warn'
          ? '#FBBF24'
          : '#94A3B8';
      ctx.fillText(`${statusGlyph(r.status)} ${statusLabelBn(r.status)} (${r.score})`, 660, y + 2);
      y += 68;
    }

    // QR Code section
    if (qrDataUrl) {
      const img = new Image();
      img.src = qrDataUrl;
      await new Promise<void>((res) => {
        img.onload = () => res();
        img.onerror = () => res();
      });
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(72, 976, 176, 176);
      ctx.drawImage(img, 80, 984, 160, 160);
    }

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '22px sans-serif';
    ctx.fillText('স্ক্যান করে রিপোর্ট যাচাই করুন', 278, 1026);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '18px monospace';
    ctx.fillText(`তারিখ: ${activeReport.createdAt.slice(0, 16).replace('T', ' ')}`, 278, 1062);
    if (activeReport.imei) {
      ctx.fillText(`IMEI: ${activeReport.imei}`, 278, 1094);
    }
    ctx.fillStyle = '#64748B';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      'সতর্কতা: এটি সফটওয়্যার পরীক্ষিত রিপোর্ট; ১০০% হার্ডওয়্যার গ্যারান্টি নয়।',
      278,
      1138
    );

    const fileName = `PhoneKhati-${activeReport.id}.png`;
    const dataUrl = canvas.toDataURL('image/png');
    if (nativeSavePng(dataUrl, fileName)) {
      setPngSavedMsg('গ্যালারিতে সেভ হয়েছে (Pictures/PhoneKhati)');
      setTimeout(() => setPngSavedMsg(''), 3500);
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    setPngSavedMsg('ডাউনলোড শুরু হয়েছে');
    setTimeout(() => setPngSavedMsg(''), 2500);
  };

  return (
    <div className="space-y-8">
      {/* External Verified Banner */}
      {(isExternalVerified || selectedReport) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-cyan-950/25 px-4 py-3 text-sm text-cyan-100">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>
              {isExternalVerified
                ? 'আপনি QR লিংক থেকে শেয়ার করা একটি রিপোর্ট যাচাই করছেন।'
                : `সংরক্ষিত রিপোর্ট দেখা হচ্ছে: ${selectedReport?.id}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedReport(null);
              if (isExternalVerified) onClearVerified();
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            বর্তমান রিপোর্টে ফিরুন
          </button>
        </div>
      )}

      {/* Official Report Card */}
      <section className="reticle-frame rounded-2xl border border-slate-800 bg-[#0C121B] p-5 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 border-b border-slate-800/80 pb-6">
          <div className="space-y-2">
            <div className="text-xs font-mono text-cyan-400 tracking-wide">
              {activeReport.id} · CHECKSUM {activeReport.checksum}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
              ডিজিটাল ফোন হেলথ রিপোর্ট
            </h2>
            <p className="text-sm text-slate-400">
              {activeReport.deviceLabel} · {formatDateTimeBn(activeReport.createdAt)}
              {activeReport.imei ? ` · IMEI ${activeReport.imei}` : ''}
            </p>
            {activeReport.shopName && (
              <p className="text-xs text-emerald-400 font-medium pt-0.5">
                ✓ ভেরিফায়েড শপ সিল: {activeReport.shopName}
              </p>
            )}
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="text-right">
              <div className="text-xs text-slate-400">খাঁটি স্কোর</div>
              <div className="font-mono tabular-nums text-4xl sm:text-5xl font-bold text-slate-50">
                {activeReport.testedCount > 0 ? activeReport.overallScore : '--'}
                <span className="text-lg text-slate-400 font-normal">/100</span>
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums">
                {activeReport.passedCount} পাস · {activeReport.testedCount}/{TEST_META.length} পরীক্ষিত
              </div>
            </div>
          </div>
        </div>

        {/* Results Ledger */}
        <div className="divide-y divide-slate-800/80">
          {TEST_META.map((meta) => {
            const r = activeReport.results[meta.id];
            return (
              <div
                key={meta.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100">
                    <span className="font-mono text-slate-500 mr-2">{meta.order}.</span>
                    {meta.title}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {r.summary}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums text-xs">
                  <span className="text-slate-400">{meta.modeLabel}</span>
                  <span className={`font-semibold ${statusTextColor(r.status)}`}>
                    {statusGlyph(r.status)} {statusLabelBn(r.status)}
                  </span>
                  <span className="w-10 text-right text-slate-200">
                    {r.status === 'pending' ? '—' : `${r.score}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* QR Code + Actions */}
        <div className="grid grid-cols-1 md:grid-cols-[148px_1fr] gap-6 pt-5 border-t border-slate-800/80 items-center">
          <div className="w-[148px] h-[148px] rounded-xl bg-slate-100 p-2 mx-auto md:mx-0 flex items-center justify-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="রিপোর্ট যাচাই QR কোড"
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-slate-600">QR তৈরি হচ্ছে...</span>
            )}
          </div>

          <div className="space-y-4">
            <div className="text-sm text-slate-300 leading-relaxed">
              ক্রেতা বা কাস্টমারকে এই <strong className="text-slate-100">QR কোড বা শেয়ার লিংক</strong> পাঠান—স্ক্যান করলেই তারা আপনার ফোনের এই সময়ের রিপোর্ট দেখতে পারবেন।
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={downloadPngCard}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {pngSavedMsg ? 'সেভ হয়েছে!' : 'PNG কার্ড সেভ'}
              </button>

              <button
                type="button"
                onClick={copyShareText}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-slate-900 px-4 py-2 text-sm text-slate-200 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                {copied ? 'কপি হয়েছে' : 'লিংক কপি করুন'}
              </button>

              {!isExternalVerified && !selectedReport && (
                <button
                  type="button"
                  onClick={saveToHistory}
                  disabled={summary.testedCount === 0}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-700 hover:border-emerald-500/50 disabled:opacity-45 bg-slate-900 px-4 py-2 text-sm text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <History className="w-4 h-4" />
                  {savedNotice ? 'হিস্ট্রিতে সেভ হয়েছে' : 'হিস্ট্রিতে সেভ করুন'}
                </button>
              )}

              {activeReport.testedCount === 0 && (
                <button
                  type="button"
                  onClick={onGoToScan}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 px-4 py-2 text-sm text-cyan-300 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  আগে স্ক্যান করুন
                </button>
              )}
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              সততা ঘোষণা: কোনো সফটওয়্যার অ্যাপ একা ১০০% হার্ডওয়্যার গ্যারান্টি দিতে পারে না। মাদারবোর্ডের ভেতরের রিপেয়ার, ওয়াটার ড্যামেজ বা কপি পার্টস যাচাইয়ে অভিজ্ঞ টেকনিশিয়ানের পরামর্শ নিন।
            </p>
          </div>
        </div>
      </section>

      {/* Subtle Free-Tier Ad Slot */}
      <AdSlot
        plan={plan}
        adConfig={adConfig}
        placementLabel="রিপোর্ট পেজ ফুটার"
        onUpgradeClick={onGoToPlans}
      />

      {/* Saved History List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-slate-100">
              সংরক্ষিত রিপোর্ট হিস্ট্রি
            </h3>
            <p className="text-xs text-slate-400">
              {plan === 'free'
                ? `ফ্রি প্যাকেজে সর্বোচ্চ ৩টি হিস্ট্রি সেভ হয় (এখন ${history.length}/3)`
                : 'প্রো/শপ প্যাকেজে আনলিমিটেড আগে ও পরে রিপোর্ট তুলনা করা যায়'}
            </p>
          </div>
          {plan === 'free' && history.length >= 3 && (
            <button
              type="button"
              onClick={onGoToPlans}
              className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              আনলিমিটেড হিস্ট্রির জন্য প্রো নিন
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#0A1018] px-5 py-8 text-center text-sm text-slate-400">
            এখনো কোনো রিপোর্ট সেভ করা হয়নি। পরীক্ষা শেষে “হিস্ট্রিতে সেভ করুন” বাটনে ট্যাপ করুন।
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-[#0C121B] divide-y divide-slate-800/80">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <button
                  type="button"
                  onClick={() => setSelectedReport(item)}
                  className="text-left min-w-0 flex-1 cursor-pointer group"
                >
                  <div className="text-sm font-medium text-slate-100 group-hover:text-cyan-300 transition-colors truncate">
                    {item.id} · {item.deviceLabel}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {formatDateTimeBn(item.createdAt)} · স্কোর {item.overallScore}/100 · {item.passedCount}/{item.testedCount} পাস
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteHistory(item.id)}
                  aria-label="রিপোর্ট মুছুন"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
