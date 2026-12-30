import { useState } from 'react';
import {
  Check,
  Shield,
  Store,
  Sparkles,
  SlidersHorizontal,
  TrendingUp,
  Lock,
  LogOut,
  KeyRound,
} from 'lucide-react';
import { AdConfig, PlanTier } from '../types';
import repairBenchImg from '../assets/images/tech_repair_bench_1798570363690.jpg';

interface PlansViewProps {
  plan: PlanTier;
  shopName: string;
  onPlanChange: (p: PlanTier) => void;
  onShopNameChange: (v: string) => void;
}

const PLANS: Array<{
  id: PlanTier;
  name: string;
  price: string;
  period: string;
  subtitle: string;
  features: string[];
  cta: string;
}> = [
  {
    id: 'free',
    name: 'ফ্রি (Free)',
    price: '৳০',
    period: 'আজীবন',
    subtitle: 'সাধারণ ব্যবহারকারী ও প্রথমবার কেনাবেচার জন্য',
    features: [
      'সব ৮টি হার্ডওয়্যার, RAM/স্টোরেজ ও অডিও টেস্ট',
      'ভেরিফাইযোগ্য QR রিপোর্ট কার্ড ও PNG ডাউনলোড',
      'সর্বশেষ ৩টি রিপোর্ট হিস্ট্রি সেভ',
      'সর্বোচ্চ ১টি হালকা নন-ইন্ট্রুসিভ বিজ্ঞাপন',
    ],
    cta: 'বর্তমানে ফ্রি চালু',
  },
  {
    id: 'pro',
    name: 'প্রো ইউজার',
    price: '৳১৯৯',
    period: 'এককালীন / বা ৳৪৯ মাসিক',
    subtitle: 'যারা নিয়মিত ফোন কেনাবেচা ও পরীক্ষা করেন',
    features: [
      'সম্পূর্ণ বিজ্ঞাপনমুক্ত (Zero Ads)',
      'আনলিমিটেড রিপোর্ট হিস্ট্রি ও আগে-পরে তুলনা',
      'স্পিকার ওয়াটার-ইজেক্ট (165 Hz) প্রো টুল',
      'কোনো পপ-আপ বা সীমাবদ্ধতা ছাড়া দ্রুত স্ক্যান',
    ],
    cta: 'প্রো ডেমো চালু করুন',
  },
  {
    id: 'shop',
    name: 'শপ / টেকনিশিয়ান',
    price: '৳৩৯৯',
    period: 'মাসিক',
    subtitle: 'মোবাইল সার্ভিসিং দোকান ও রিসেলারদের জন্য',
    features: [
      'প্রো প্যাকেজের সব সুবিধা + জিরো অ্যাড',
      'রিপোর্ট কার্ডে দোকানের নাম ও ভেরিফায়েড সিল',
      'কাস্টমারের মেরামতের আগে ও পরে প্রমাণপত্র',
      'ভবিষ্যতে ক্লাউড IMEI রেজিস্টার ও টিম লগইন',
    ],
    cta: 'শপ ডেমো চালু করুন',
  },
];

export function PlansView({ plan, shopName, onPlanChange, onShopNameChange }: PlansViewProps) {
  return (
    <div className="space-y-10">
      <div className="max-w-2xl space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
          সবার জন্য ফ্রি, চাইলে প্রিমিয়াম সুবিধা
        </h2>
        <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
          মূল ডায়াগনস্টিক ও QR রিপোর্ট চিরদিন ফ্রি রাখা হয়েছে যাতে দ্রুত জনপ্রিয় হয়। যারা বিজ্ঞাপনমুক্ত অভিজ্ঞতা বা দোকানের ব্র্যান্ডেড রিপোর্ট চান, তারা প্রো বা শপ প্যাকেজ নিতে পারবেন।
        </p>
      </div>

      {/* 3-tier grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {PLANS.map((item) => {
          const isActive = plan === item.id;
          return (
            <div
              key={item.id}
              className={`rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
                isActive
                  ? 'border-cyan-400/70 bg-[#0D1724]'
                  : 'border-slate-800 bg-[#0C121B]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-slate-100">{item.name}</h3>
                  {isActive && (
                    <span className="text-xs font-mono text-cyan-300">সক্রিয়</span>
                  )}
                </div>

                <div>
                  <div className="font-mono tabular-nums text-3xl font-bold text-slate-50">
                    {item.price}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{item.period}</div>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{item.subtitle}</p>

                <ul className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  {item.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-slate-200">
                      <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onPlanChange(item.id)}
                className={`mt-6 min-h-[44px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                    : item.id === 'pro'
                    ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                {isActive ? 'সক্রিয় প্যাকেজ' : item.cta}
              </button>
            </div>
          );
        })}
      </div>

      {/* Shop branding preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch rounded-2xl border border-slate-800 bg-[#0C121B] overflow-hidden">
        <div className="lg:col-span-5 relative min-h-[220px] bg-slate-900">
          <img
            src={repairBenchImg}
            alt="স্মার্টফোন সার্ভিসিং ডেস্ক"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0C121B]/85 via-transparent to-transparent" />
        </div>
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
          <div className="flex items-center gap-2 text-xs text-cyan-400 font-medium">
            <Store className="w-4 h-4" />
            <span>মোবাইল শপ ও টেকনিশিয়ান ব্র্যান্ডিং</span>
          </div>
          <h3 className="text-xl font-bold text-slate-100">
            রিপোর্ট কার্ডে আপনার দোকানের নাম ও সিল বসান
          </h3>
          <p className="text-sm text-slate-400 leading-relaxed">
            শপ প্যাকেজ চালু থাকলে রিপোর্ট ও PNG কার্ডে আপনার দোকানের নাম “ভেরিফায়েড শপ সিল” হিসেবে যুক্ত হবে। এটি কাস্টমারের বিশ্বাস বাড়ায় এবং আপনাকে সবচেয়ে স্থায়ী মাসিক আয় এনে দেবে।
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <input
              type="text"
              value={shopName}
              onChange={(e) => onShopNameChange(e.target.value)}
              placeholder="আপনার দোকানের নাম লিখুন (যেমন: রাইসা মোবাইল ল্যাব)"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={() => onPlanChange('shop')}
              className="min-h-[42px] rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 px-4 py-2 text-sm font-medium text-cyan-300 cursor-pointer whitespace-nowrap"
            >
              শপ প্রিভিউ দেখুন
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            নোট: এখন এটি প্রিভিউ/ডেমো সুইচার হিসেবে কাজ করছে। লাইভ লঞ্চের সময় bKash / Nagad / SSLCommerz বা Google Play Billing যুক্ত করা যাবে।
          </p>
        </div>
      </div>
    </div>
  );
}

interface MonetizationViewProps {
  plan: PlanTier;
  adConfig: AdConfig;
  onAdConfigChange: (next: AdConfig) => void;
  onChangeAdminPin?: (newPin: string) => Promise<boolean> | boolean;
  onAdminLogout?: () => void;
}

const OTHER_REVENUE = [
  {
    icon: Store,
    title: '০১. ভেরিফায়েড শপ সাবস্ক্রিপশন (সবচেয়ে বেশি আয়)',
    body: 'বাংলাদেশের শত শত মোবাইল সার্ভিসিং দোকান ও পুরোনো ফোন বিক্রেতাদের কাছে মাসে ৳২৯৯–৳৪৯৯ মূল্যে ব্র্যান্ডেড রিপোর্ট কার্ড ও কাস্টমার রেকর্ড সেবা। মাত্র ১০০টি দোকানেই মাসে ৳৩০,০০০–৳৫০,০০০ স্থায়ী আয় সম্ভব।',
  },
  {
    icon: Sparkles,
    title: '০২. এককালীন “রিপোর্ট পাস” (৳২০–৳৫০)',
    body: 'কেউ বছরে একবার ফোন বিক্রি করে — সে মাসিক সাবস্ক্রিপশন নেবে না। কিন্তু বিকাশ/নগদে ৳২০–৳৩০ দিয়ে ১টি অ্যাড-মুক্ত সার্টিফায়েড রিপোর্ট ও হাই-রেস PDF নিতে অনেকেই রাজি হবে।',
  },
  {
    icon: TrendingUp,
    title: '০৩. ট্রেড-ইন ও এক্সেসরিজ অ্যাফিলিয়েট',
    body: 'রিপোর্টে যদি ব্যাটারি দুর্বল বা স্ক্রিনে দাগ দেখায়, তাহলে নিচে প্রাসঙ্গিক অরিজিনাল চার্জার, ব্যাটারি সার্ভিস বা “এক্সচেঞ্জ অফার” দেখিয়ে কমিশন নেওয়া যায় — এটা বিরক্তিকর অ্যাডের চেয়ে অনেক বেশি কার্যকর।',
  },
  {
    icon: Shield,
    title: '০৪. মার্কেটপ্লেস ও কর্পোরেট বাই-ব্যাক API',
    body: 'ফেসবুক পেজ, রিসেলার গ্রুপ বা ছোট ই-কমার্স সাইটের জন্য বাল্ক চেক ও ভেরিফায়েড ব্যাজ সেবা বিক্রি করা যায়।',
  },
];

export function MonetizationView({
  plan,
  adConfig,
  onAdConfigChange,
  onChangeAdminPin,
  onAdminLogout,
}: MonetizationViewProps) {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handlePinSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPin.trim();
    if (cleaned.length < 4 || cleaned.length > 12) {
      setPinMsg({ type: 'err', text: 'নতুন পিন ৪ থেকে ১২ অক্ষরের মধ্যে হতে হবে।' });
      return;
    }
    if (cleaned !== confirmPin.trim()) {
      setPinMsg({ type: 'err', text: 'দুটি পিন একরকম নয়।' });
      return;
    }
    if (!onChangeAdminPin) return;
    const ok = await onChangeAdminPin(cleaned);
    if (ok) {
      setNewPin('');
      setConfirmPin('');
      setPinMsg({ type: 'ok', text: 'অ্যাডমিন পিন সফলভাবে পরিবর্তন হয়েছে।' });
    } else {
      setPinMsg({ type: 'err', text: 'পিন সংরক্ষণ করা যায়নি।' });
    }
  };

  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
          হালকা বিজ্ঞাপন (AdSense / AdMob) ও আয়ের উৎস
        </h2>
        <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
          ব্যবহারকারীকে বিরক্ত না করে অ্যাপ জনপ্রিয় রাখার সেরা নিয়ম: <strong className="text-slate-100">টেস্ট চলার সময় কোনো পপ-আপ অ্যাড দেবেন না।</strong> শুধু রিপোর্ট বা নিচের অংশে সর্বোচ্চ ১টি ছোট ব্যানার রাখুন।
        </p>
      </div>

      {/* Admin Security & Session Card */}
      {(onChangeAdminPin || onAdminLogout) && (
        <section className="rounded-2xl border border-emerald-500/30 bg-[#0A131A] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                  অ্যাডমিন নিরাপত্তা ও সেশন
                </h3>
                <p className="text-xs text-slate-400">
                  সাধারণ ব্যবহারকারীরা এই ট্যাব দেখতে পান না — শুধু আপনার পিনে আনলক হয়।
                </p>
              </div>
            </div>
            {onAdminLogout && (
              <button
                type="button"
                onClick={onAdminLogout}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-300 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                সাইন আউট ও লুকান
              </button>
            )}
          </div>

          {onChangeAdminPin && (
            <form onSubmit={handlePinSave} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                  নতুন অ্যাডমিন পিন
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="নতুন পিন লিখুন"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  পিন পুনরায় লিখুন
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="নিশ্চিত করুন"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer whitespace-nowrap"
              >
                পিন পরিবর্তন করুন
              </button>
            </form>
          )}

          {pinMsg && (
            <p
              className={`text-xs font-medium ${
                pinMsg.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {pinMsg.text}
            </p>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/80 pt-3">
            সততা নোট: এই অফলাইন APK-তে পিন লক ও অ্যাড সেটিংস শুধু এই ডিভাইসে সংরক্ষিত থাকে। APK রিবিল্ড ছাড়াই সবার ফোনে দূর থেকে অ্যাড কোড পরিবর্তন করতে চাইলে ভবিষ্যতে ঐচ্ছিক Firebase ক্লাউড সিঙ্ক যুক্ত করা যাবে।
          </p>
        </section>
      )}

      {/* Ad Config Console */}
      <section className="rounded-2xl border border-slate-800 bg-[#0C121B] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                বিজ্ঞাপন স্লট সেটিংস (মালিকের কন্ট্রোল)
              </h3>
              <p className="text-xs text-slate-400">
                {plan === 'free'
                  ? 'এখন ফ্রি প্যাকেজ চালু থাকায় হালকা ১টি ব্যানার স্লট সক্রিয় আছে।'
                  : 'এখন প্রো/শপ চালু থাকায় সব বিজ্ঞাপন সম্পূর্ণ বন্ধ আছে।'}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <span className="text-xs text-slate-300">
              {adConfig.enabled ? 'অ্যাড চালু' : 'অ্যাড বন্ধ'}
            </span>
            <input
              type="checkbox"
              checked={adConfig.enabled}
              onChange={(e) => onAdConfigChange({ ...adConfig, enabled: e.target.checked })}
              className="w-4 h-4 accent-cyan-400"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              মোড নির্বাচন করুন
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => onAdConfigChange({ ...adConfig, mode: 'preview' })}
                className={`py-2 px-3 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  adConfig.mode === 'preview'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                প্রিভিউ প্লেসহোল্ডার
              </button>
              <button
                type="button"
                onClick={() => onAdConfigChange({ ...adConfig, mode: 'adsense' })}
                className={`py-2 px-3 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  adConfig.mode === 'adsense'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                লাইভ AdSense
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              AdSense Publisher ID (ওয়েব অ্যাপের জন্য)
            </label>
            <input
              type="text"
              value={adConfig.adsenseClientId}
              onChange={(e) => onAdConfigChange({ ...adConfig, adsenseClientId: e.target.value })}
              placeholder="ca-pub-XXXXXXXXXXXXXXXX"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              AdSense Ad Slot ID
            </label>
            <input
              type="text"
              value={adConfig.adsenseSlotId}
              onChange={(e) => onAdConfigChange({ ...adConfig, adsenseSlotId: e.target.value })}
              placeholder="1234567890"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              AdMob Banner Unit ID (Android APK বানানোর সময়)
            </label>
            <input
              type="text"
              value={adConfig.admobBannerUnitId}
              onChange={(e) => onAdConfigChange({ ...adConfig, admobBannerUnitId: e.target.value })}
              placeholder="ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed border-t border-slate-800/80 pt-4">
          <strong className="text-slate-200">AdSense বনাম AdMob:</strong> ওয়েবসাইট/ওয়েব অ্যাপে সরাসরি <strong className="text-slate-200">Google AdSense</strong> কাজ করে। আর এই অ্যাপকে Capacitor/Android Studio দিয়ে APK/Play Store অ্যাপে রূপান্তর করলে <strong className="text-slate-200">Google AdMob</strong> ব্যবহার করবেন (এতে Banner + ঐচ্ছিক Rewarded অ্যাড রাখা সবচেয়ে ভালো — কোনো বিরক্তিকর পপ-আপ দেবেন না)।
        </p>
      </section>

      {/* Other High-Revenue Streams */}
      <section className="space-y-4">
        <h3 className="text-xl font-bold text-slate-100">
          অ্যাডের চেয়েও বড় ও স্থায়ী আয়ের উৎসগুলো
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {OTHER_REVENUE.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-slate-800 bg-[#0C121B] p-5 space-y-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 text-cyan-400 shrink-0" />
                  <h4 className="text-sm font-semibold text-slate-100">{item.title}</h4>
                </div>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
