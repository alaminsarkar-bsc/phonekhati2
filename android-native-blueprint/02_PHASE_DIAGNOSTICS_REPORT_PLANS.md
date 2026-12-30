# PhoneKhati Native Android Blueprint — Part 2 of 3
## Auto-Pilot Diagnostics (8 Tests), Report Card, QR Export & Plans

Send this file to **Android Studio Gemini** AFTER Part 1 compiles and runs cleanly.

---

### Prompt to Android Studio Gemini

Continue building **"ফোন খাঁটি"** (`com.phonekhati.app`) on top of Part 1. Keep the exact Dark Obsidian design system (`#060A10` canvas, `#0C121B` card, `#22D3EE` cyan, `#10B981` emerald, `#F59E0B` amber, `#F43F5E` rose) and Bengali-first copy. Implement **Part 2 of 3**: the full Diagnostics Engine, Auto-Pilot with Bengali Voice, Report Card with PNG/JSON/QR export, Plans, and Admin Ad Config.

#### 1. Exact Data Models (`DiagnosticModels.kt`)
```kotlin
enum class TestStatus { PENDING, PASS, WARN, FAIL, MANUAL }
enum class TestMode { AUTO, HYBRID, MANUAL }
enum class PlanTier { FREE, PRO, SHOP }

enum class TestId(
    val order: String,
    val title: String,
    val shortTitle: String,
    val subtitle: String,
    val modeLabel: String,
    val mode: TestMode,
    val weight: Int
) {
    MEMORY_STORAGE("01", "র‍্যাম ও স্টোরেজ (eMMC/UFS) অ্যান্টি-ফেক টেস্ট", "RAM/ROM",
        "বাইট-প্যাটার্ন রাইট/রিড হ্যাশ চেক, MB/s স্পিড ও RAM বিট-ফ্লিপ পরীক্ষা", "সম্পূর্ণ অটো", TestMode.AUTO, 20),
    AUDIO_LOOPBACK("02", "অটো স্পিকার ও মাইক লুপব্যাক", "অডিও",
        "ফোন নিজেই নির্দিষ্ট টোন বাজিয়ে মাইকে শুনে FFT বিশ্লেষণ করবে", "অটো + মানুষ", TestMode.HYBRID, 18),
    TOUCH_GRID("03", "টাচ স্ক্রিন গ্রিড পরীক্ষা", "টাচ",
        "পুরো স্ক্রিনে আঙুল ঘুরিয়ে ডেড জোন ও মাল্টি-টাচ শনাক্ত", "অটো ট্র্যাক", TestMode.AUTO, 14),
    DISPLAY_COLOR("04", "ডিসপ্লে ও ডেড পিক্সেল", "ডিসপ্লে",
        "লাল, সবুজ, নীল, সাদা ও কালো স্ক্রিনে দাগ বা বার্ন-ইন পরীক্ষা", "মানুষ নিশ্চিত", TestMode.MANUAL, 12),
    CAMERA_OPTICS("05", "ক্যামেরা ও শার্পনেস স্ক্যান", "ক্যামেরা",
        "ফ্রন্ট/ব্যাক ক্যামেরার রেজোলিউশন ও এজ-কন্ট্রাস্ট ফোকাস যাচাই", "অটো + মানুষ", TestMode.HYBRID, 12),
    MOTION_SENSORS("06", "সেন্সর ও ভাইব্রেশন মোটর", "সেন্সর",
        "জাইরোস্কোপ, এক্সেলেরোমিটার রিয়েল-টাইম হরাইজন ও ভাইব্রেশন পিং", "অটো ট্র্যাক", TestMode.AUTO, 8),
    BATTERY_POWER("07", "ব্যাটারি ও চার্জিং অবস্থা", "ব্যাটারি",
        "চার্জ লেভেল, চার্জিং স্ট্যাটাস ও সিস্টেম সাপোর্ট রিডিং", "অটো রিড", TestMode.AUTO, 8),
    PHYSICAL_CHECK("08", "বাইরের বডি ও IMEI চেকলিস্ট", "ফিজিক্যাল",
        "স্ক্রু, পোর্ট, লেন্স, রসিদ এবং IMEI চেকসাম যাচাই", "মানুষ নিশ্চিত", TestMode.MANUAL, 8);
}
```
Notice weights sum strictly to **100** (`20+18+14+12+12+8+8+8 = 100`).

#### 2. Weighted Score, IMEI Luhn & Report Checksum (`DiagnosticUtils.kt`)
- **Weighted Score**: Include only tests where `status != PENDING`:
  `score = round((sum((result.score / 100.0) * meta.weight) / sum(meta.weight)) * 100)`
- **IMEI Validation (`validateImeiLuhn`)**:
  - Strip non-digits; require exactly 15 digits.
  - Standard Luhn mod-10 checksum. Return Bengali reason text:
    - Valid: `"Luhn চেকসাম বৈধ (BTRC/অফিসিয়াল রেজিস্ট্রেশন আলাদাভাবে যাচাই করুন)"`
    - Invalid: `"Luhn চেকসাম মিলেনি — IMEI নম্বরটি আবার দেখুন"`
- **Report ID**: Deterministic FNV-1a 32-bit hash encoded base-36 uppercase, padded to 7 chars → `"PK-${code.substring(0,4)}-${code.substring(4,7)}"`
- **Checksum**: 8-char uppercase hex dual-mix hash over the report payload.

#### 3. Bengali Voice Guidance (`BengaliSpeaker.kt`)
- Wrap `android.speech.tts.TextToSpeech`:
  - Try `Locale("bn", "BD")`, fall back to `Locale("bn", "IN")`, then `Locale.getDefault()`.
  - `speechRate = 0.96f`, `pitch = 1.0f`.
  - Respect the global sound ON/OFF toggle from the top bar.
  - Queue pending speech if `onInit` hasn't completed yet.

#### 4. Scan Dashboard & Auto-Pilot (`ScanScreen.kt`)
- Hero card at top:
  - Subtle dark radar/optical sweep graphic (Compose Canvas animation, respect reduced motion).
  - Weighted health score ring (`0–100`), tested count (`X/8`), pass/warn/fail counts.
  - Big primary CTA: **`অটো-পাইলট শুরু করুন`** (guided sequential runner stepping smoothly through tests with Bengali TTS voice instructions, Skip/Pause/Next buttons).
  - Secondary action: reset session.
- Grid/list of all **8 Test Cards** showing order (`01`–`08`), Bengali title, mode label, status badge (`পাস`, `সতর্কতা`, `ফেল`, `ম্যানুয়াল`, `বাকি`), and score. Tapping opens the dedicated full-screen test composable:
  1. **Memory & Storage (`MemoryStorageTest`)**: calls Part 1's `runStorageBench` + `runRamBench`, flags zero errors as PASS, scores based on error count and flash speed tier.
  2. **Audio Loopback (`AudioLoopbackTest`)**: plays known sine tone frequency via `AudioTrack` while capturing `AudioRecord` PCM; detects peak energy / FFT SNR to score speaker + mic, plus manual confirm option.
  3. **Touch Grid (`TouchGridTest`)**: full-screen edge-to-edge matrix of touchable cells (`pointerInput`), turns lit cyan/emerald as finger drags across, tracks max multi-touch pointer count, auto-passes when full coverage achieved (with Exit button so user is never trapped).
  4. **Display Dead-Pixel Color Test (`DisplayColorTest`)**: full-screen tap-to-cycle solid colors (Red, Green, Blue, White, Black) with temporary system-bars-hidden immersive mode, then asks user to confirm Pass / Warn / Fail.
  5. **Camera Optics (`CameraOpticsTest`)**: CameraX live preview supporting Front/Back switch, reads resolution, computes Laplacian/edge-contrast sharpness score from `ImageAnalysis`, plus manual confirmation.
  6. **Motion Sensors (`MotionSensorsTest`)**: `SensorManager` accelerometer + gyroscope live bubble/horizon tilt visualizer + one-tap vibration motor ping test.
  7. **Battery & Power (`BatteryPowerTest`)**: reads live battery %, temp, voltage, mA, health, charging state; flags overheat (`>= 45°C`) or dead/over-voltage.
  8. **Physical Checklist (`PhysicalChecklistTest`)**: checklist for screws, charging port, camera lens, body cracks, receipt/box + IMEI input field with instant Luhn validator + quick access to speaker water eject tone.

#### 5. Report Card & Export (`ReportScreen.kt`)
- Editable Shop Name (`দোকানের নাম`) & IMEI field.
- Renders a verifiable Report Card showing:
  - Report ID (`PK-XXXX-XXX`), timestamp, device label, IMEI, shop name (verified mark if `SHOP` tier).
  - Overall score (`0–100`) & checksum (`8 hex chars`).
  - All 8 test statuses & scores.
  - **Offline QR Code** generated via `com.google.zxing:core` encoding the compact JSON report payload.
- **3 Real Native Export Actions**:
  1. **Save PNG to Gallery**: render the report card composable/Canvas to a crisp `Bitmap` and save via `MediaStore.Images.Media` into `Pictures/PhoneKhati/` with `IS_PENDING` flag (legacy File fallback on API < 29 + media scan broadcast) + Toast.
  2. **Save JSON to Downloads**: save full JSON report via `MediaStore.Downloads` into `Downloads/PhoneKhati/` + Toast.
  3. **Share Text**: Android `Intent.ACTION_SEND` chooser (`text/plain`).
- Saved **Report History** list stored locally via DataStore/SharedPreferences (view/delete old reports).

#### 6. Plans (`PlansScreen.kt`) & Admin Ad Settings (`MonetizeScreen.kt`)
- **Plans (`FREE`, `PRO`, `SHOP`)**: Clean comparison cards describing Free diagnostics vs Pro (clean report card, no ads) vs Shop (verified shop badge on report cards). Persist selected tier locally.
- **Admin Ad Settings (`monetize`)**: Hidden from normal navigation unless unlocked via a PIN modal using **salted SHA-256 hash comparison** stored in DataStore (prompt the owner to set/change their own PIN on first unlock — do NOT display or hardcode any plaintext PIN in UI strings or code!). Controls: ads enabled toggle, mode (`preview` / `adsense`), AdMob Banner Unit ID field, preview banner card.

#### 7. Persistence (`AppPreferences.kt`)
Persist locally via **Jetpack DataStore (Preferences)** (or SharedPreferences):
- Current 8 `TestResult` items
- Saved `SavedReport` history list (JSON serialized)
- Selected `PlanTier`
- Shop name string
- Ad config JSON
- Admin PIN SHA-256 hash (empty until configured)
- Dismissed Quick Share review batch key (used in Part 3)

Ensure Part 2 compiles cleanly with zero errors before finishing.
