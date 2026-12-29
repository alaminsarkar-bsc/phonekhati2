import { useEffect, useRef } from 'react';
import { AdConfig, PlanTier } from '../types';

interface AdSlotProps {
  plan: PlanTier;
  adConfig: AdConfig;
  placementLabel: string;
  onUpgradeClick?: () => void;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdSlot({ plan, adConfig, placementLabel, onUpgradeClick }: AdSlotProps) {
  const pushedRef = useRef(false);

  const shouldRender = plan === 'free' && adConfig.enabled;
  const hasRealAdSense =
    adConfig.mode === 'adsense' &&
    /^ca-pub-\d{10,20}$/.test(adConfig.adsenseClientId.trim()) &&
    /^\d{6,16}$/.test(adConfig.adsenseSlotId.trim());

  useEffect(() => {
    if (!shouldRender || !hasRealAdSense || pushedRef.current) return;
    try {
      const existing = document.querySelector('script[data-pk-adsense="true"]');
      if (!existing) {
        const s = document.createElement('script');
        s.async = true;
        s.crossOrigin = 'anonymous';
        s.dataset.pkAdsense = 'true';
        s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
          adConfig.adsenseClientId.trim()
        )}`;
        document.head.appendChild(s);
      }
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushedRef.current = true;
    } catch {
      // Ad blockers or offline sandboxes safely skip injection
    }
  }, [shouldRender, hasRealAdSense, adConfig.adsenseClientId, adConfig.adsenseSlotId]);

  if (!shouldRender) return null;

  return (
    <aside
      aria-label="স্পনসরড বিজ্ঞাপন"
      className="w-full rounded-xl border border-slate-800/90 bg-[#0A1018] px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] text-slate-400">
        <span>
          বিজ্ঞাপন · {placementLabel} · সর্বোচ্চ ১টি হালকা ব্যানার
        </span>
        {onUpgradeClick && (
          <button
            type="button"
            onClick={onUpgradeClick}
            className="text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            বিজ্ঞাপন সরাতে প্রো নিন
          </button>
        )}
      </div>

      {hasRealAdSense ? (
        <div className="min-h-[60px] flex items-center justify-center overflow-hidden">
          <ins
            className="adsbygoogle block w-full"
            style={{ display: 'block', minHeight: '60px' }}
            data-ad-client={adConfig.adsenseClientId.trim()}
            data-ad-slot={adConfig.adsenseSlotId.trim()}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-2 border-t border-slate-800/70">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-200 truncate">
              অ্যাডসেন্স / অ্যাডমব প্লেসহোল্ডার স্লট (৩২০×৫০ / রেসপনসিভ)
            </p>
            <p className="text-xs text-slate-400">
              “আয় ও অ্যাড” ট্যাবে আপনার আসল Publisher ID বসালেই লাইভ বিজ্ঞাপন দেখাবে — প্রো ইউজাররা কোনো অ্যাড দেখবেন না।
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            AdSlot Ready
          </span>
        </div>
      )}
    </aside>
  );
}
