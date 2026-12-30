# PhoneKhati Native Android Blueprint — Part 1 of 3
## Foundation, Design System, Device Info & Hardware Lab

Copy and paste this entire file into **Android Studio Gemini** FIRST. Wait until Part 1 builds and runs cleanly before sending Part 2.

---

### Prompt to Android Studio Gemini

Build **Part 1 of 3** of a 100% native, offline-first Android app named **"ফোন খাঁটি"** (English internal name: `PhoneKhati`, package: `com.phonekhati.app`) using **Kotlin**, **Jetpack Compose**, **Material 3**, **Navigation Compose**, **Kotlin Coroutines / Flow**, and clean **MVVM architecture**.

Do NOT use WebView anywhere. Everything must be 100% native Android Kotlin + Compose.

#### 1. Gradle & Platform Config
- `minSdk = 26` (Android 8.0), `targetSdk = 35`, `compileSdk = 35`
- Kotlin + Compose BOM (latest stable), `androidx.lifecycle:lifecycle-viewmodel-compose`, `androidx.navigation:navigation-compose`, `androidx.datastore:datastore-preferences`, `androidx.biometric:biometric`, `androidx.camera:camera-*` (for Part 2/3), `com.google.zxing:core` (for offline QR generation/decoding in Part 2/3).
- Bundle offline fonts in `res/font/` (fallback cleanly if missing):
  - **Hind Siliguri** (Bengali UI & body copy — `sans`)
  - **Chakra Petch** (numeric/display headings)
  - **JetBrains Mono** (telemetry numbers, IPs, hashes, sizes)

#### 2. Complete `AndroidManifest.xml` Requirements
Set `android:usesCleartextTraffic="true"` on `<application>` (needed for offline local Hotspot HTTP sharing in Part 3).

Declare these permissions:
- `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `VIBRATE`, `WAKE_LOCK`
- `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`
- `NFC`, `USE_BIOMETRIC`, `USE_FINGERPRINT`
- `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`
- `NEARBY_WIFI_DEVICES` (`android:usesPermissionFlags="neverForLocation"`, API 33+)
- `BLUETOOTH_SCAN` (`android:usesPermissionFlags="neverForLocation"`, API 31+), `BLUETOOTH_CONNECT` (API 31+)
- `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO` (API 33+)
- `READ_EXTERNAL_STORAGE` (`android:maxSdkVersion="32"`), `WRITE_EXTERNAL_STORAGE` (`android:maxSdkVersion="28"`)

Add `<queries>` for:
- `ACTION_MAIN` / `CATEGORY_LAUNCHER` (to list installed apps for APK sharing in Part 3)
- `android.intent.action.TTS_SERVICE` (for Bengali voice guidance in Part 2)

#### 3. Exact Dark Obsidian Design System (NO light mode toggle)
Create `Theme.kt` and `Color.kt` using these exact values:
- Canvas background: `#060A10`
- Card surface: `#0C121B`
- Elevated surface: `#111926`
- Recessed input/well: `#070C14`
- Hairline border: `#1E293B` (or `Color(0x2494A3B8)`)
- Cyan accent border: `Color(0x4722D3EE)`
- Primary accent: `#22D3EE` (bright cyan) / `#06B6D4` (cyan button)
- Success / pass / receive: `#10B981` (emerald)
- Warning: `#F59E0B` (amber)
- Error / fail: `#F43F5E` (rose)
- Text primary: `#F1F5F9` / `#F8FAFC`
- Text secondary: `#94A3B8`
- Text muted: `#64748B`
- Dark obsidian system status bar & navigation bar (`#060A10`, dark icons disabled).
- Clean, calm spacing (`16.dp`–`20.dp` card padding, `16.dp`–`24.dp` rounded corners). Avoid noisy badge/pill clutter, telemetry spam, or console-log UI.

#### 4. App Navigation Shell (All Exact Bengali Labels)
Use a single `Scaffold` with dark top bar (App Icon + `"ফোন খাঁটি"`, sound toggle button, subtle plan/admin lock trigger) and bottom navigation bar on phones (NavigationRail on wide screens/tablets):

| Route ID | Bottom Tab (Mobile) | Rail Label (Desktop/Tablet) | Purpose |
|---|---|---|---|
| `scan` | `স্ক্যান` | `স্ক্যান` | Main diagnostic dashboard (built in Part 2) |
| `lab` | `ল্যাব` | `ল্যাব` | Hardware Lab with 7 sub-tabs (built in THIS Part 1) |
| `share` | `শেয়ার` | `শেয়ার` | Offline Quick Share (built in Part 3) |
| `info` | `ইনফো` | `ডিভাইস ইনফো` | Full real hardware snapshot (built in THIS Part 1) |
| `report` | `রিপোর্ট` | `রিপোর্ট` | Report Card + QR + Export (built in Part 2) |
| `plans` | *(top bar/link)* | `প্যাকেজ` | Plans Free / Pro / Shop (built in Part 2) |
| `monetize` | `অ্যাড` *(admin only)* | `আয় ও অ্যাড` *(admin only)* | PIN-locked ad settings (built in Part 2) |

For now in Part 1, create clean placeholder composables for `scan`, `share`, `report`, `plans`, and `monetize` so the whole app compiles and navigates immediately. Fully implement `info` and `lab`.

#### 5. Native Hardware Engine (`HardwareRepository.kt`)
Port all real Android telemetry methods cleanly to Kotlin (reference `android-native-bridge/PhoneKhatiNativeBridge.java` if available in the project):
1. **`getHardwareSnapshot()`**:
   - `Build.BRAND`, `MANUFACTURER`, `MODEL`, `DEVICE`, `BOARD`, `HARDWARE`, `Build.SOC_MODEL` (API 31+), `Build.VERSION.RELEASE`, `SDK_INT`, `SECURITY_PATCH`
   - `ActivityManager.MemoryInfo` (`totalMem`, `availMem` in MB)
   - `StatFs(Environment.getDataDirectory().path)` (total & free GB)
   - Best-effort storage bus detection (`UFS` vs `eMMC` via `ro.boot.bootdevice`, `/sys/block/sda`, `/sys/block/mmcblk0`, `/proc/mounts`; fallback text: `"SELinux / OS নিরাপত্তায় লক করা"`)
   - Storage vendor/model/revision/CID best-effort sysfs reads
   - Battery sticky broadcast (`ACTION_BATTERY_CHANGED`): level %, temp °C, voltage mV, health text in Bengali (`ভালো (Good)`, `অতিরিক্ত গরম (Overheat)`, `নষ্ট (Dead)`, `অতিরিক্ত ভোল্টেজ`, `অতিরিক্ত ঠান্ডা`), tech, charging state, `BatteryManager.BATTERY_PROPERTY_CURRENT_NOW` (mA)
   - Supported display refresh rates (`display.supportedModes` unique sorted Hz list)
   - `SensorManager.getSensorList(Sensor.TYPE_ALL)` (name, vendor, type, power mA)
   - `CameraManager.cameraIdList.size`
2. **`runStorageBench(sizeMb: Int)`** (run on `Dispatchers.IO`, clamp `8..128` MB):
   - Writes 1 MB pseudo-random verified pattern blocks to `cacheDir/pk_flash_bench.bin`, calls `fos.fd.sync()` for real eMMC/UFS silicon flush, measures sequential write MB/s.
   - Reads back sequentially verifying checksums (`errors`), measures sequential read MB/s.
   - Runs 256 random 4 KB read/write operations via `RandomAccessFile` + `fd.sync()` for random IOPS & MB/s.
   - Always deletes temp file in `finally`.
   - Infers flash tier (`UFS 3.x / 4.0`, `UFS 2.1 / 2.2`, `eMMC 5.1`, etc.).
3. **`runRamBench(sizeMb: Int)`** (clamp `8..64` MB):
   - Allocates `IntArray`, writes two alternating bit-flip patterns (`0xAA55AA55 ^ (i and 0xFF)` then `0x55AA55AA ^ (i and 0xFF)`), reads back verifying zero bit-flips, reports write/read MB/s, errors, and total/avail RAM. Handle `OutOfMemoryError` safely.
4. **`getChargerTelemetry()`**:
   - Returns level %, temp °C, voltage mV, live current mA (normalize uA vs mA safely), avg current mA, real **watts** (`(V) * (A)`), plugged type (`AC চার্জার`, `USB পোর্ট`, `ওয়্যারলেস চার্জার`, `ডিসচার্জিং (ব্যাটারি)`), charging/full flags, health text.
5. **`getNetworkLabSnapshot()`**:
   - Active transport (`Wi-Fi`, `মোবাইল ডেটা`, `Ethernet`, `অফলাইন`), Airplane Mode, Wi-Fi enabled/connected/linkMbps/freqMhz/RSSI dBm, SIM count, carrier name, data network type (`5G (NR)`, `4G (LTE)`, `3G`, `2G`), cellular dBm (API 29+), Bluetooth supported/enabled, NFC supported/enabled, GPS supported/enabled.
6. **`vibratePattern(mode: String)`**:
   - Modes: `short` (`[0,110]`), `double` (`[0,90,80,90]`), `heavy` (`[0,550]`), `pulse` (`[0,120,70,120,70,120,70,180]`), `sos`, `stop`. Use `VibrationEffect.createWaveform` on API 26+.
7. **`getSecurityCheck()`**:
   - Checks common `su` binary paths, Magisk hint, `test-keys`, `Settings.Global.DEVELOPMENT_SETTINGS_ENABLED`, `ADB_ENABLED`, emulator hints, verified boot state, bootloader unlocked hint, debuggable flag, risk score (0–100), risk level, Bengali indicators list.

#### 6. Device Info Screen (`DeviceInfoScreen.kt`)
Display clean sectioned obsidian cards with mono telemetry values:
- ডিভাইস ও SoC পরিচিতি (ব্র্যান্ড, মডেল, বোর্ড, চিপসেট, Android ভার্সন, সিকিউরিটি প্যাচ)
- মেমোরি ও স্টোরেজ (RAM মোট/ফাঁকা, স্টোরেজ মোট/ফাঁকা, বাস টাইপ `UFS`/`eMMC`, ভেন্ডর/মডেল)
- ডিসপ্লে ও ক্যামেরা (রেজোলিউশন, সাপোর্টেড রিফ্রেশ রেট Hz চিপ, ক্যামেরা সংখ্যা)
- ব্যাটারি অবস্থা (%, তাপমাত্রা °C, ভোল্টেজ mV, কারেন্ট mA, হেলথ)
- হার্ডওয়্যার সেন্সর তালিকা (সার্চ/স্ক্রলযোগ্য)

#### 7. Hardware Lab Screen (`HardwareLabScreen.kt`)
Include **all 7 exact scrollable sub-tabs**:
1. `RAM ও স্টোরেজ` — Run Storage Bench (size selector) & RAM Bit-Flip Bench with live progress & MB/s + IOPS results.
2. `ফিঙ্গারপ্রিন্ট` — Check fingerprint/biometric hardware & enrollment; trigger `BiometricPrompt` test showing latency (ms) and pass/fail state.
3. `চার্জার (W)` — Live 1-second polling wattage meter (`W`, `mA`, `mV`, `°C`, plugged type, health).
4. `নেটওয়ার্ক ও GPS` — Live snapshot of Wi-Fi RSSI/speed/frequency, SIM/Carrier/4G/5G, Bluetooth, NFC, GPS, Airplane Mode.
5. `স্পিকার ও ভাইব্রেশন` — Real sine-wave `AudioTrack` speaker cleaner with 4 exact modes:
   - `পানি বের করা` (`165 Hz`)
   - `ধুলা ঝাড়া` (`220–420 Hz` sweep)
   - `ডীপ পালস` (`140 Hz Pulse`)
   - `হাই-বার্স্ট` (`650 Hz`)
   + Vibration pattern tester buttons (`শর্ট ট্যাপ`, `ডাবল পালস`, `হেভি র‍্যাম্প`, `রাইদম পালস`, `SOS সিগন্যাল`, Stop).
6. `সিকিউরিটি` — Cards for: `Root স্ট্যাটাস (su / Magisk)`, `Bootloader / Verified Boot`, `কাস্টম / আনসাইনড ROM`, `Developer Options`, `USB Debugging (ADB)`, `ডিভাইস সত্যতা (এমুলেটর)`.
7. `CPU থ্রটলিং` — Multi-threaded short CPU stress benchmark (15–30s on `Dispatchers.Default`) plotting live GOPS/relative throughput bars to detect thermal throttling.

Make sure Part 1 compiles cleanly with zero errors before finishing.
