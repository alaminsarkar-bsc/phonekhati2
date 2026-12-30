export interface InfoRow {
  label: string;
  value: string;
  mono?: boolean;
  note?: string;
}

export interface InfoSection {
  id: string;
  title: string;
  subtitle: string;
  rows: InfoRow[];
}

export interface ApiCapability {
  name: string;
  supported: boolean;
  detail: string;
}

export interface CodecSupport {
  codec: string;
  type: 'ভিডিও' | 'অডিও';
  status: 'পূর্ণ সাপোর্ট' | 'সম্ভাব্য' | 'নেই';
}

export interface DeepDeviceReport {
  capturedAt: string;
  sections: InfoSection[];
  capabilities: ApiCapability[];
  codecs: CodecSupport[];
  rawUserAgent: string;
  gpuRenderer: string;
  phoneModel: string;
  osVersion: string;
  refreshHz: number | null;
}

interface UADataHighEntropy {
  architecture?: string;
  bitness?: string;
  fullVersionList?: Array<{ brand: string; version: string }>;
  mobile?: boolean;
  model?: string;
  platform?: string;
  platformVersion?: string;
  uaFullVersion?: string;
}

function getWebGLInfo(): {
  vendor: string;
  renderer: string;
  version: string;
  glsl: string;
  maxTexture: string;
  maxViewport: string;
  maxRenderbuffer: string;
  webgl2: boolean;
} {
  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2');
    const gl = (gl2 ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) {
      return {
        vendor: 'সাপোর্ট নেই',
        renderer: 'WebGL নিষ্ক্রিয়',
        version: '—',
        glsl: '—',
        maxTexture: '—',
        maxViewport: '—',
        maxRenderbuffer: '—',
        webgl2: false,
      };
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = dbg
      ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || gl.getParameter(gl.VENDOR))
      : String(gl.getParameter(gl.VENDOR));
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gl.getParameter(gl.RENDERER))
      : String(gl.getParameter(gl.RENDERER));
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null;
    return {
      vendor,
      renderer,
      version: String(gl.getParameter(gl.VERSION) || '—'),
      glsl: String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) || '—'),
      maxTexture: `${gl.getParameter(gl.MAX_TEXTURE_SIZE)} px`,
      maxViewport: vp ? `${vp[0]}×${vp[1]} px` : '—',
      maxRenderbuffer: `${gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)} px`,
      webgl2: Boolean(gl2),
    };
  } catch {
    return {
      vendor: 'সীমাবদ্ধ',
      renderer: 'পড়া যায়নি',
      version: '—',
      glsl: '—',
      maxTexture: '—',
      maxViewport: '—',
      maxRenderbuffer: '—',
      webgl2: false,
    };
  }
}

export function measureRefreshRate(durationMs = 900): Promise<number> {
  return new Promise((resolve) => {
    let frames = 0;
    const start = performance.now();
    const tick = (now: number) => {
      frames += 1;
      if (now - start >= durationMs) {
        const hz = Math.round((frames * 1000) / Math.max(1, now - start));
        resolve(hz);
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
}

function detectCodecs(): CodecSupport[] {
  const video = document.createElement('video');
  const audio = document.createElement('audio');
  const vList: Array<[string, string]> = [
    ['H.264 / AVC (MP4)', 'video/mp4; codecs="avc1.42E01E"'],
    ['H.265 / HEVC (MP4)', 'video/mp4; codecs="hvc1.1.6.L93.B0"'],
    ['VP9 (WebM)', 'video/webm; codecs="vp9"'],
    ['AV1 (MP4)', 'video/mp4; codecs="av01.0.05M.08"'],
  ];
  const aList: Array<[string, string]> = [
    ['AAC (MP4)', 'audio/mp4; codecs="mp4a.40.2"'],
    ['Opus (WebM)', 'audio/webm; codecs="opus"'],
    ['MP3', 'audio/mpeg'],
    ['FLAC', 'audio/flac'],
  ];

  const mapState = (res: CanPlayTypeResult): CodecSupport['status'] =>
    res === 'probably' ? 'পূর্ণ সাপোর্ট' : res === 'maybe' ? 'সম্ভাব্য' : 'নেই';

  return [
    ...vList.map(([codec, mime]) => ({
      codec,
      type: 'ভিডিও' as const,
      status: mapState(video.canPlayType(mime)),
    })),
    ...aList.map(([codec, mime]) => ({
      codec,
      type: 'অডিও' as const,
      status: mapState(audio.canPlayType(mime)),
    })),
  ];
}

function detectCapabilities(): ApiCapability[] {
  const w = window as unknown as Record<string, unknown>;
  const n = navigator as unknown as Record<string, unknown>;
  return [
    { name: 'DeviceMotion (Accelerometer)', supported: 'DeviceMotionEvent' in window, detail: 'গতি/কম্পন' },
    { name: 'DeviceOrientation (Gyroscope)', supported: 'DeviceOrientationEvent' in window, detail: 'ঘূর্ণন কোণ' },
    { name: 'Ambient / Magnetometer Sensor', supported: 'Magnetometer' in w, detail: 'কম্পাস (Generic Sensor)' },
    { name: 'Proximity Sensor API', supported: 'ProximitySensor' in w, detail: 'কান/নিকটতা' },
    { name: 'Vibration Motor API', supported: typeof navigator.vibrate === 'function', detail: 'হ্যাপটিক পিং' },
    { name: 'Geolocation (GPS)', supported: 'geolocation' in navigator, detail: 'লোকেশন' },
    { name: 'Web Bluetooth', supported: 'bluetooth' in n, detail: 'ব্লুটুথ হার্ডওয়্যার' },
    { name: 'Web NFC (NDEFReader)', supported: 'NDEFReader' in w, detail: 'NFC চিপ' },
    { name: 'WebUSB', supported: 'usb' in n, detail: 'USB ডিভাইস' },
    { name: 'WebGPU', supported: 'gpu' in n, detail: 'নেক্সট-জেন GPU' },
    { name: 'WebAssembly (WASM)', supported: typeof WebAssembly === 'object', detail: 'ফাস্ট কম্পিউট' },
    { name: 'WebAuthn (Fingerprint/Face)', supported: 'PublicKeyCredential' in w, detail: 'বায়োমেট্রিক' },
    { name: 'Service Worker (PWA)', supported: 'serviceWorker' in navigator, detail: 'অফলাইন অ্যাপ' },
    { name: 'Wake Lock API', supported: 'wakeLock' in n, detail: 'স্ক্রিন অন রাখা' },
    { name: 'Web Share API', supported: typeof navigator.share === 'function', detail: 'ডাইরেক্ট শেয়ার' },
    { name: 'Clipboard API', supported: 'clipboard' in navigator, detail: 'কপি/পেস্ট' },
  ];
}

export async function collectDeepDeviceInfo(): Promise<DeepDeviceReport> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: {
      mobile?: boolean;
      platform?: string;
      brands?: Array<{ brand: string; version: string }>;
      getHighEntropyValues?: (hints: string[]) => Promise<UADataHighEntropy>;
    };
    connection?: {
      effectiveType?: string;
      type?: string;
      downlink?: number;
      rtt?: number;
      saveData?: boolean;
    };
    getBattery?: () => Promise<{
      level: number;
      charging: boolean;
      chargingTime: number;
      dischargingTime: number;
    }>;
  };

  let uaHigh: UADataHighEntropy = {};
  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      uaHigh = await nav.userAgentData.getHighEntropyValues([
        'architecture',
        'bitness',
        'fullVersionList',
        'model',
        'platform',
        'platformVersion',
        'uaFullVersion',
      ]);
    } catch {
      uaHigh = {};
    }
  }

  const ua = navigator.userAgent || '';
  const platformName = uaHigh.platform || nav.userAgentData?.platform || navigator.platform || 'অজানা';
  const osVersion = uaHigh.platformVersion || (/Android\s+([\d.]+)/i.exec(ua)?.[1] ?? /OS\s+([\d_]+)/i.exec(ua)?.[1]?.replace(/_/g, '.') ?? 'OS লুকানো');
  const phoneModel =
    uaHigh.model?.trim() ||
    (/;\s*([A-Za-z0-9\- ]+?)\s+Build\//i.exec(ua)?.[1] ?? 'OS নিরাপত্তায় লুকানো');

  const gl = getWebGLInfo();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '—';

  // JS heap memory (Chromium)
  const perfMem = (performance as unknown as {
    memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
  }).memory;

  // Storage estimate
  let quotaText = 'সীমাবদ্ধ';
  let usageText = '—';
  let persistedText = 'অজানা';
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (est.quota) quotaText = `${(est.quota / 1024 ** 3).toFixed(2)} GB (${(est.quota / 1024 ** 2).toFixed(0)} MB)`;
      if (est.usage !== undefined) usageText = `${(est.usage / 1024 ** 2).toFixed(2)} MB`;
      if (navigator.storage.persisted) {
        persistedText = (await navigator.storage.persisted()) ? 'স্থায়ী (Persistent)' : 'সাধারণ (Volatile)';
      }
    } catch {
      // Safe fallback
    }
  }

  // Battery
  let batLevel = 'সীমাবদ্ধ';
  let batState = '—';
  let batTime = '—';
  if (typeof nav.getBattery === 'function') {
    try {
      const b = await nav.getBattery();
      batLevel = `${Math.round(b.level * 100)}%`;
      batState = b.charging ? 'চার্জ হচ্ছে' : 'ডিসচার্জ হচ্ছে';
      const sec = b.charging ? b.chargingTime : b.dischargingTime;
      batTime = Number.isFinite(sec) && sec > 0 ? `~${Math.round(sec / 60)} মিনিট` : 'গণনায়';
    } catch {
      // Blocked
    }
  }

  // Media devices count
  let audioIn = 0;
  let audioOut = 0;
  let videoIn = 0;
  let deviceLabels: string[] = [];
  if (navigator.mediaDevices?.enumerateDevices) {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      devs.forEach((d) => {
        if (d.kind === 'audioinput') audioIn += 1;
        if (d.kind === 'audiooutput') audioOut += 1;
        if (d.kind === 'videoinput') videoIn += 1;
        if (d.label) deviceLabels.push(d.label);
      });
    } catch {
      // Safe fallback
    }
  }

  // Display gamut & HDR checks
  const p3 = window.matchMedia?.('(color-gamut: p3)').matches;
  const rec2020 = window.matchMedia?.('(color-gamut: rec2020)').matches;
  const hdr = window.matchMedia?.('(dynamic-range: high)').matches;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;

  const dpr = window.devicePixelRatio || 1;
  const physW = Math.round(window.screen.width * dpr);
  const physH = Math.round(window.screen.height * dpr);
  const orient = window.screen.orientation
    ? `${window.screen.orientation.type} (${window.screen.orientation.angle}°)`
    : '—';

  const browserFull =
    uaHigh.fullVersionList
      ?.filter((b) => !/Not.*A.*Brand/i.test(b.brand))
      .map((b) => `${b.brand} ${b.version}`)
      .join(' · ') || 'User-Agent দেখুন';

  const conn = nav.connection;

  const sections: InfoSection[] = [
    {
      id: 'software',
      title: 'সিস্টেম ও সফটওয়্যার ভার্সন',
      subtitle: 'OS, ফোন মডেল, রেন্ডার ইঞ্জিন ও ভাষা',
      rows: [
        { label: 'ডিভাইস মডেল (রিপোর্টেড)', value: phoneModel, mono: true },
        { label: 'অপারেটিং সিস্টেম', value: platformName, mono: true },
        { label: 'OS / প্ল্যাটফর্ম ভার্সন', value: osVersion, mono: true },
        { label: 'CPU আর্কিটেকচার ও বিট', value: `${uaHigh.architecture || 'লুকানো'} · ${uaHigh.bitness ? uaHigh.bitness + '-bit' : 'লুকানো'}`, mono: true },
        { label: 'মোবাইল ফর্ম-ফ্যাক্টর', value: uaHigh.mobile === true || /Mobi/i.test(ua) ? 'হ্যাঁ (Mobile)' : 'না (Desktop/Tablet)' },
        { label: 'WebView / রেন্ডার ইঞ্জিন', value: browserFull, mono: true },
        { label: 'ভাষা ও লোকেল', value: `${navigator.language} (${(navigator.languages || []).slice(0, 3).join(', ')})` },
        { label: 'টাইমজোন', value: tz, mono: true },
        { label: 'অটোমেশন / WebDriver', value: navigator.webdriver ? 'সক্রিয় (Automation)' : 'না (স্বাভাবিক ডিভাইস)' },
      ],
    },
    {
      id: 'soc_gpu',
      title: 'প্রসেসর (CPU), RAM ও GPU চিপসেট',
      subtitle: 'WebGL আনমাস্কড হার্ডওয়্যার তথ্য',
      rows: [
        { label: 'লজিক্যাল CPU কোর', value: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} Cores` : 'সীমাবদ্ধ', mono: true },
        { label: 'RAM (OS রিপোর্টেড বাকেট)', value: nav.deviceMemory ? `~${nav.deviceMemory} GB` : 'OS লুকিয়ে রেখেছে', mono: true },
        { label: 'GPU ভেন্ডর (Vendor)', value: gl.vendor, mono: true },
        { label: 'GPU রেন্ডারার / চিপ', value: gl.renderer, mono: true },
        { label: 'WebGL / WebGL2', value: `${gl.webgl2 ? 'WebGL 2.0 সাপোর্টেড' : 'WebGL 1.0'} · ${gl.version}`, mono: true },
        { label: 'GLSL শেডার ভার্সন', value: gl.glsl, mono: true },
        { label: 'ম্যাক্স টেক্সচার সাইজ', value: gl.maxTexture, mono: true },
        { label: 'ম্যাক্স ভিউপোর্ট / রেন্ডারবাফার', value: `${gl.maxViewport} · ${gl.maxRenderbuffer}`, mono: true },
        {
          label: 'JS হিপ মেমোরি (ব্যবহৃত / লিমিট)',
          value: perfMem
            ? `${(perfMem.usedJSHeapSize / 1024 ** 2).toFixed(1)} MB / ${(perfMem.jsHeapSizeLimit / 1024 ** 2).toFixed(0)} MB`
            : 'শুধু Chromium ইঞ্জিনে দেখা যায়',
          mono: true,
        },
      ],
    },
    {
      id: 'display',
      title: 'ডিসপ্লে, কালার গ্যামুট ও টাচ প্যানেল',
      subtitle: 'পিক্সেল ডেনসিটি, HDR ও ইনপুট তথ্য',
      rows: [
        { label: 'ফিজিক্যাল পিক্সেল (আনুমানিক)', value: `${physW} × ${physH} px`, mono: true },
        { label: 'লজিক্যাল রেজোলিউশন (CSS)', value: `${window.screen.width} × ${window.screen.height} px`, mono: true },
        { label: 'বর্তমান ভিউপোর্ট', value: `${window.innerWidth} × ${window.innerHeight} px`, mono: true },
        { label: 'Pixel Ratio (DPR)', value: `${dpr.toFixed(2)}x`, mono: true },
        { label: 'কালার ডেপথ', value: `${window.screen.colorDepth}-bit`, mono: true },
        { label: 'কালার গ্যামুট ও HDR', value: `${rec2020 ? 'Rec.2020' : p3 ? 'Display-P3' : 'sRGB'} · ${hdr ? 'HDR সাপোর্টেড' : 'SDR'}`, mono: true },
        { label: 'ম্যাক্স মাল্টি-টাচ পয়েন্ট', value: `${navigator.maxTouchPoints || 0} Points`, mono: true },
        { label: 'পয়েন্টার টাইপ', value: coarsePointer ? 'আঙুল / টাচস্ক্রিন (Coarse)' : 'মাউস / ট্র্যাকপ্যাড (Fine)' },
        { label: 'স্ক্রিন ওরিয়েন্টেশন', value: orient, mono: true },
      ],
    },
    {
      id: 'storage_power',
      title: 'স্টোরেজ কোটা, ব্যাটারি ও মিডিয়া হার্ডওয়্যার',
      subtitle: 'eMMC/UFS অ্যাক্সেসিবল কোটা ও ক্যামেরা/মাইক সংখ্যা',
      rows: [
        { label: 'অ্যাপ স্টোরেজ কোটা', value: quotaText, mono: true },
        { label: 'বর্তমানে ব্যবহৃত ডেটা', value: usageText, mono: true },
        { label: 'স্টোরেজ পারসিস্টেন্স', value: persistedText },
        { label: 'ব্যাটারি চার্জ লেভেল', value: batLevel, mono: true },
        { label: 'চার্জিং অবস্থা ও সময়', value: `${batState} · ${batTime}` },
        { label: 'শনাক্তকৃত ক্যামেরা সংখ্যা', value: `${videoIn} টি`, mono: true },
        { label: 'শনাক্তকৃত মাইক্রোফোন / স্পিকার', value: `${audioIn} মাইক · ${audioOut} আউটপুট`, mono: true },
        ...(deviceLabels.length
          ? [{ label: 'মিডিয়া ডিভাইস নাম', value: deviceLabels.join(' · ') }]
          : []),
      ],
    },
    {
      id: 'network',
      title: 'নেটওয়ার্ক ও কানেক্টিভিটি',
      subtitle: 'ডেটা স্পিড, লেটেন্সি ও অনলাইন অবস্থা',
      rows: [
        { label: 'ইন্টারনেট স্ট্যাটাস', value: navigator.onLine ? 'অনলাইন (সংযুক্ত)' : 'অফলাইন' },
        { label: 'নেটওয়ার্ক টাইপ', value: conn?.type || conn?.effectiveType?.toUpperCase() || 'অজানা', mono: true },
        { label: 'ডাউনলিংক অনুমান', value: conn?.downlink ? `~${conn.downlink} Mbps` : 'সীমাবদ্ধ', mono: true },
        { label: 'RTT লেটেন্সি', value: conn?.rtt !== undefined ? `${conn.rtt} ms` : 'সীমাবদ্ধ', mono: true },
        { label: 'ডেটা সেভার মোড', value: conn?.saveData ? 'চালু' : 'বন্ধ' },
        { label: 'সিস্টেম সময়', value: new Date().toLocaleString('bn-BD') },
      ],
    },
  ];

  return {
    capturedAt: new Date().toISOString(),
    sections,
    capabilities: detectCapabilities(),
    codecs: detectCodecs(),
    rawUserAgent: ua,
    gpuRenderer: gl.renderer,
    phoneModel,
    osVersion,
    refreshHz: null,
  };
}
