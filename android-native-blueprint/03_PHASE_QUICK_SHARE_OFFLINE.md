# PhoneKhati Native Android Blueprint — Part 3 of 3
## Offline Quick Share (True SHAREit Hotspot + QR Flow)

Send this file to **Android Studio Gemini** LAST, after Part 1 and Part 2 compile and run cleanly.

---

### Prompt to Android Studio Gemini

Implement **Part 3 of 3** for **"ফোন খাঁটি"** (`com.phonekhati.app`): the complete 100% offline **Quick Share (`দ্রুত শেয়ার`)** feature inside the `share` tab. Port all low-level networking & Hotspot stability fixes directly from `android-native-bridge/PhoneKhatiShareServer.java` and `android-native-bridge/MainActivity.java`.

No internet, no external server, no Firebase, no WebView.

#### 1. Exact True SHAREit Role Flow (Do NOT invert roles!)
- **Home screen (`stage = HOME`)**: Clean minimal top bar (`PK-XXXX` radar code, editable device name, `বন্ধ করুন` button when active) + **2 large role buttons**:
  1. **`পাঠান` (Send)** — subtitle: `ফাইল বাছাই → QR স্ক্যান` (cyan accent `#22D3EE`)
  2. **`গ্রহণ করুন` (Receive)** — subtitle: `অটো হটস্পট ও QR দেখান` (emerald accent `#10B981`)
  - Compact stats row: `পাঠানো` (bytesSent), `প্রাপ্ত` (bytesReceived), `ফাইল` (received count).
  - If any runtime permissions are missing, show **1 prominent amber banner** at top: `"সব পারমিশন একবারে চালু করুন"` (lists missing count + `Allow` button) requesting ALL share permissions in one batch (`NEARBY_WIFI_DEVICES` API 33+, `ACCESS_FINE/COARSE_LOCATION` API < 33, `BLUETOOTH_SCAN/CONNECT` API 31+, `READ_MEDIA_IMAGES/VIDEO/AUDIO` API 33+, `READ_EXTERNAL_STORAGE` API < 33, `WRITE_EXTERNAL_STORAGE` API ≤ 28, `CAMERA`).
  - Keep screen awake (`WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON`) whenever not on `HOME`.

- **Role 1 — Receiver (`stage = RECEIVE_QR`)**:
  - Automatically starts embedded HTTP server on port `8787` (fallback if busy) AND calls `WifiManager.startLocalOnlyHotspot(...)`.
  - Shows **1 crystal-clear Hotspot QR code** encoding:
    `WIFI:T:WPA;S:<escaped_ssid>;P:<escaped_password>;;`
  - Show SSID + copyable password underneath.
  - Strip surrounding quotes from `WifiConfiguration.SSID` / `preSharedKey` on Android 8–10.
  - Keep `WifiLock` (`WIFI_MODE_FULL_LOW_LATENCY` / `FULL_HIGH_PERF`) and `PowerManager.PARTIAL_WAKE_LOCK` held while active so Android never drops the Hotspot.
  - If `ERROR_INCOMPATIBLE_MODE` or failure occurs, display clear Bengali reason + `আবার চেষ্টা` + `হটস্পট সেটিংস` (`android.settings.TETHER_SETTINGS`) buttons.
  - Optional toggle: `অ্যাপ ছাড়া নিতে ব্রাউজার QR` (shows `http://<ip>:8787` portal QR for phones without PhoneKhati) + `রাডার` fallback link.

- **Role 2 — Sender (`stage = SEND_STUDIO`)**:
  - Does NOT show a Hotspot QR on the Sender! Sender picks items first across underline category tabs:
    - `অ্যাপস` — list real installed apps via `PackageManager` with their **real original app icons**, search bar, optional `সিস্টেম` apps toggle, multi-select checkmark extracting the real APK path (`applicationInfo.sourceDir`).
    - `ছবি` — system document/media picker (`image/*`, `ALLOW_MULTIPLE`).
    - `ভিডিও` — `video/*`.
    - `অডিও` — `audio/*`.
    - `ফাইল` — `*/*`.
    - `প্রাপ্ত` (shown only when connected to a peer, lets Sender browse/pull peer's shared files).
  - **Sticky bottom action bar** showing selected count + total bytes + `মুছুন` + big **`পাঠান`** button:
    - If not yet connected to Receiver → opens the **compact Camera QR Scanner** (`CameraX` + `ML Kit Barcode` or `ZXing` offline decoder — NO giant full-screen zoom crop; use a crisp compact square viewport around `280.dp × 280.dp` with `FIT_CENTER` preview scale, runtime `CAMERA` permission check, and flashlight torch toggle).
    - As soon as Receiver's `WIFI:` QR is scanned → auto-join Receiver's Hotspot via `WifiNetworkSpecifier.Builder` (Android 10+; legacy `WifiManager.addNetwork` on Android 8–9) → handshake → **auto-send all selected files immediately**!
    - If already connected → sends immediately.

#### 2. Critical Android 10–15 Stability Fixes (MUST include all!)
1. **Live Radio Status Warnings** (poll every 1s in `ShareStatus.radio`):
   - `wifiEnabled`: if `false` on `SEND_STUDIO`, show amber banner `"Wi-Fi সুইচ বন্ধ আছে — হটস্পটে যুক্ত হতে Wi-Fi চালু করুন"` with 1-tap **`Wi-Fi চালু করুন`** button launching **`Settings.Panel.ACTION_WIFI`** (in-app bottom sheet on API 29+, fallback `ACTION_WIFI_SETTINGS`).
   - `locationEnabled`: if `false` on `RECEIVE_QR` and hotspot not active, show amber notice `"অটো-হটস্পট চালু করতে ফোনের Location চালু করুন"`.
   - `routerWifiOn || mobileDataOn`: while not yet connected to peer, show quiet hint `"ভালো ও স্থায়ী সংযোগের জন্য অন্য Wi-Fi ও মোবাইল ডেটা বন্ধ রাখুন"` (plus `Wi-Fi প্যানেল` button if router Wi-Fi is on).
2. **`onLinkPropertiesChanged(Network, LinkProperties)`**:
   - Store `latestLinkProperties` inside the `NetworkCallback`. Many Android 10–15 phones fire `onAvailable()` *before* DHCP assigns an IPv4 address! Re-trigger gateway discovery when `onLinkPropertiesChanged` arrives if peer URL isn't found yet.
3. **Parallel Gateway Discovery (NO thread-pool starvation!)**:
   - Collect gateway candidates: `latestLinkProperties` DHCP server/route gateways + `192.168.43.1`, `192.168.49.1`, `192.168.137.1`, `192.168.225.1`, etc.
   - Size the probe executor pool to cover all `gateways.size * probePorts.size` tasks in parallel (capped at `32`), retry loop up to 15 attempts until Receiver responds to `/ping` or `/info`.
4. **Socket Binding & Reliable Streaming**:
   - Route every peer HTTP request directly through `joinedHotspotNetwork.openConnection(url)` so Mobile Data cannot hijack traffic.
   - `ServerSocket.reuseAddress = true`, `socket.tcpNoDelay = true`, `soTimeout = 120_000`, handle `Expect: 100-continue`.
   - Use `setFixedLengthStreamingMode(file.length())` only for real local `File`s; use `setChunkedStreamingMode(65536)` for `content://` URIs.
   - Retry each file upload up to **3 times** with `800ms` backoff.
   - Run a **4-second keep-alive ping** coroutine/thread while connected so OEM power saving doesn't drop the Hotspot.
5. **Safe MediaStore Saving on Xiaomi / Vivo / Oppo**:
   - On Android 10+, insert into `MediaStore.Downloads` (`RELATIVE_PATH = "Download/PhoneKhati"`, `IS_PENDING = 1`) with guessed MIME type.
   - If OEM MediaStore returns `null` or throws (common for `.apk` files!), **retry with `"application/octet-stream"`**.
   - If that still fails, fall back to `context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)/PhoneKhati/`.
   - Always clear `IS_PENDING = 0` on success, or delete the pending URI on failure.
6. **Clear Bengali Error Messages**:
   - On `onUnavailable()`: `"পপআপে Connect দিন ও পুরোনো Wi-Fi ডিসকানেক্ট করে চেষ্টা করুন"`
   - On `onLost()`: `"সংযোগ বিচ্ছিন্ন হয়েছে"`
   - Show live progress bar (`পাঠানো হচ্ছে` / `নেওয়া হচ্ছে`, `done/total`, filename, `%`).

#### 3. Auto-Unselect & One-Time Send/Receive Review (Exact UX Rule!)
- **Auto-unselect after send**: Inside the send loop, immediately remove each file from the selected queue right after it uploads successfully (`sharedFiles.remove(entry)`). If 2 succeed and 1 fails, only the 2 already-sent files are unselected and the failed file remains selected for retry.
- **One-time Review Batch (`lastCompleted`)**:
  - Track `{ id, direction ("send"|"receive"), atMs, files: [{ name, sizeBytes, savedAt }] }` under a lock.
  - On send completion: store the successfully sent entries as a fresh `"send"` batch and increment `id`.
  - On receive completion: if previous batch was `"receive"` within the last 12 seconds, append/prepend to the same batch (up to 50 files); else start a fresh `"receive"` batch and increment `id`.
- **One-time Review Dialog**:
  - Compare `"${batch.id}:${batch.atMs}"` against the dismissed key persisted in DataStore/SharedPreferences.
  - If unseen, show a clean modal dialog titled **`পাঠানো সম্পন্ন হয়েছে`** (cyan check icon) or **`রিসিভ সম্পন্ন হয়েছে`** (emerald check icon), total file count & size, scrollable list of files with name/size/time, and hint:
    - Receive: `"এই রিভিউটি একবারই দেখানো হবে। পরে ফাইলগুলো দেখতে ফোনের Files → Downloads/PhoneKhati ফোল্ডারে যান।"`
    - Send: `"পাঠানো ফাইলগুলো স্বয়ংক্রিয়ভাবে আন-সিলেক্ট করা হয়েছে। পরে নতুন ফাইল বাছাই করে পাঠাতে পারবেন।"`
  - Single button **`দেখা হয়েছে`** saves the dismissed key and hides the dialog permanently for that batch.
- **Do NOT render persistent duplicate received-file lists** on Home or Receive screens. Show only a single compact note pointing to `Files → Downloads/PhoneKhati` once `receivedCount > 0`.

#### 4. Optional Radar Fallback (`stage = RADAR`)
- Simple animated sonar circle + manual IP/URL input (`connectPeerByInput`) for phones already connected to the same Wi-Fi network, plus a direct button to open the Camera QR scanner.

#### 5. Final Verification Checklist
- Verify zero WebView usage, zero hardcoded secrets, all permissions declared, `minSdk 26` / `targetSdk 35`, clean MVVM separation, and offline-bundled Bengali font + ZXing QR generation/scanning.
- Build a release/debug APK and confirm there are zero Kotlin/Compose compiler errors.
