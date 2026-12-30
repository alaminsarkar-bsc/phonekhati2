package com.phonekhati.app;

import android.app.ActivityManager;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.hardware.biometrics.BiometricPrompt;
import android.hardware.camera2.CameraManager;
import android.hardware.fingerprint.FingerprintManager;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.nfc.NfcAdapter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.StatFs;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.telephony.CellSignalStrength;
import android.telephony.SignalStrength;
import android.telephony.TelephonyManager;
import android.util.Base64;
import android.view.Display;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Pure Java Android native bridge exposed to PhoneKhati WebView as window.PhoneKhatiNative.
 * Includes:
 * - Real hardware telemetry (RAM, Storage, Battery, Sensors, Display Hz, SoC, eMMC best-effort)
 * - Native Android TextToSpeech (Bengali bn-BD / bn-IN fallback) so voice guidance works in APK
 * - Native MediaStore PNG report saver (saves directly to Gallery/Pictures/PhoneKhati + Toast)
 * - Native JSON Downloads saver & Android Share Sheet
 */
public class PhoneKhatiNativeBridge implements TextToSpeech.OnInitListener {
    private final Context context;
    private final PhoneKhatiShareServer shareServer;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingSpeech = null;
    private volatile String lastBiometricJson = "{\"state\":\"idle\",\"message\":\"\",\"latencyMs\":0,\"timestamp\":0}";
    private long bioStartMs = 0L;
    private CancellationSignal bioCancel = null;

    public PhoneKhatiNativeBridge(Context context, PhoneKhatiShareServer shareServer) {
        this.context = context;
        this.shareServer = shareServer;
        mainHandler.post(() -> {
            try {
                tts = new TextToSpeech(context.getApplicationContext(), this);
            } catch (Exception ignored) {
                ttsReady = false;
            }
        });
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS && tts != null) {
            int res = tts.setLanguage(new Locale("bn", "BD"));
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                res = tts.setLanguage(new Locale("bn", "IN"));
            }
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts.setLanguage(Locale.getDefault());
            }
            tts.setSpeechRate(0.96f);
            tts.setPitch(1.0f);
            ttsReady = true;
            if (pendingSpeech != null) {
                String text = pendingSpeech;
                pendingSpeech = null;
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pk_voice");
            }
        }
    }

    public void shutdown() {
        try {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
                tts = null;
            }
        } catch (Exception ignored) {}
    }

    private void showToast(final String message) {
        mainHandler.post(() -> Toast.makeText(context, message, Toast.LENGTH_LONG).show());
    }

    @JavascriptInterface
    public void speak(final String text) {
        if (text == null || text.trim().isEmpty()) return;
        mainHandler.post(() -> {
            try {
                if (tts == null) {
                    pendingSpeech = text;
                    tts = new TextToSpeech(context.getApplicationContext(), this);
                    return;
                }
                if (!ttsReady) {
                    pendingSpeech = text;
                    return;
                }
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pk_voice");
            } catch (Exception ignored) {}
        });
    }

    @JavascriptInterface
    public void stopSpeak() {
        mainHandler.post(() -> {
            try {
                pendingSpeech = null;
                if (tts != null) tts.stop();
            } catch (Exception ignored) {}
        });
    }

    @JavascriptInterface
    public boolean savePngReport(String dataUrl, String fileName) {
        try {
            if (dataUrl == null || dataUrl.isEmpty()) return false;
            String safeName = (fileName != null && !fileName.trim().isEmpty())
                ? fileName.replaceAll("[^a-zA-Z0-9._-]", "_")
                : "PhoneKhati-Report.png";
            if (!safeName.toLowerCase(Locale.ROOT).endsWith(".png")) {
                safeName += ".png";
            }

            String base64Part = dataUrl.contains(",") ? dataUrl.substring(dataUrl.indexOf(",") + 1) : dataUrl;
            byte[] bytes = Base64.decode(base64Part, Base64.DEFAULT);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = context.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/PhoneKhati");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    showToast("রিপোর্ট সেভ করা যায়নি");
                    return false;
                }
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os != null) {
                        os.write(bytes);
                        os.flush();
                    }
                }
                values.clear();
                values.put(MediaStore.Images.Media.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "PhoneKhati");
                if (!dir.exists()) dir.mkdirs();
                File out = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(bytes);
                    fos.flush();
                }
                Intent scan = new Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE);
                scan.setData(Uri.fromFile(out));
                context.sendBroadcast(scan);
            }

            showToast("রিপোর্ট গ্যালারিতে সেভ হয়েছে: Pictures/PhoneKhati/" + safeName);
            return true;
        } catch (Exception e) {
            showToast("রিপোর্ট সেভ করতে সমস্যা হয়েছে");
            return false;
        }
    }

    @JavascriptInterface
    public boolean saveJsonFile(String jsonText, String fileName) {
        try {
            if (jsonText == null) return false;
            String safeName = (fileName != null && !fileName.trim().isEmpty())
                ? fileName.replaceAll("[^a-zA-Z0-9._-]", "_")
                : "PhoneKhati-Specs.json";
            if (!safeName.toLowerCase(Locale.ROOT).endsWith(".json")) {
                safeName += ".json";
            }
            byte[] bytes = jsonText.getBytes(StandardCharsets.UTF_8);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = context.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/PhoneKhati");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os != null) {
                        os.write(bytes);
                        os.flush();
                    }
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "PhoneKhati");
                if (!dir.exists()) dir.mkdirs();
                File out = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(bytes);
                    fos.flush();
                }
            }

            showToast("JSON সেভ হয়েছে: Downloads/PhoneKhati/" + safeName);
            return true;
        } catch (Exception e) {
            showToast("ফাইল সেভ করা যায়নি");
            return false;
        }
    }

    @JavascriptInterface
    public void shareText(final String title, final String text) {
        if (text == null || text.isEmpty()) return;
        mainHandler.post(() -> {
            try {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : "ফোন খাঁটি রিপোর্ট");
                send.putExtra(Intent.EXTRA_TEXT, text);
                Intent chooser = Intent.createChooser(send, "রিপোর্ট শেয়ার করুন");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(chooser);
            } catch (Exception ignored) {}
        });
    }

    private String safeReadSysFile(String path) {
        BufferedReader reader = null;
        try {
            File file = new File(path);
            if (file.exists() && file.canRead()) {
                reader = new BufferedReader(new FileReader(file));
                String line = reader.readLine();
                if (line != null && !line.trim().isEmpty()) {
                    return line.trim();
                }
            }
        } catch (Exception ignored) {
        } finally {
            try {
                if (reader != null) reader.close();
            } catch (Exception ignored) {}
        }
        return "SELinux / OS নিরাপত্তায় লক করা";
    }

    private String readFirstSysFile(String[] paths) {
        for (String p : paths) {
            String val = safeReadSysFile(p);
            if (!val.startsWith("SELinux")) {
                return val;
            }
        }
        return "SELinux / OS নিরাপত্তায় লক করা";
    }

    private String batteryHealthText(int code) {
        switch (code) {
            case BatteryManager.BATTERY_HEALTH_GOOD:
                return "ভালো (Good)";
            case BatteryManager.BATTERY_HEALTH_OVERHEAT:
                return "অতিরিক্ত গরম (Overheat)";
            case BatteryManager.BATTERY_HEALTH_DEAD:
                return "নষ্ট (Dead)";
            case BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE:
                return "অতিরিক্ত ভোল্টেজ";
            case BatteryManager.BATTERY_HEALTH_COLD:
                return "অতিরিক্ত ঠান্ডা";
            default:
                return "অজানা";
        }
    }

    private String readSystemProp(String key) {
        try {
            Class<?> sp = Class.forName("android.os.SystemProperties");
            java.lang.reflect.Method get = sp.getMethod("get", String.class, String.class);
            Object val = get.invoke(null, key, "");
            if (val instanceof String) {
                String s = ((String) val).trim();
                if (!s.isEmpty()) return s;
            }
        } catch (Exception ignored) {}
        return "";
    }

    private String detectStorageBusType(String bootDevice, String emmcModel) {
        String combined = (bootDevice + " " + emmcModel).toLowerCase(Locale.ROOT);
        if (combined.contains("ufshc") || combined.contains("ufs") || combined.contains("/sda")) {
            return "UFS";
        }
        if (combined.contains("sdhci") || combined.contains("mmc") || combined.contains("emmc")) {
            return "eMMC";
        }
        try {
            File f = new File("/sys/block/sda");
            if (f.exists()) return "UFS";
        } catch (Exception ignored) {}
        try {
            File f = new File("/sys/block/mmcblk0");
            if (f.exists()) return "eMMC";
        } catch (Exception ignored) {}
        BufferedReader br = null;
        try {
            br = new BufferedReader(new FileReader("/proc/mounts"));
            String line;
            while ((line = br.readLine()) != null) {
                if (line.contains(" /data ")) {
                    String lower = line.toLowerCase(Locale.ROOT);
                    if (lower.contains("sda") || lower.contains("ufs")) return "UFS";
                    if (lower.contains("mmcblk") || lower.contains("emmc")) return "eMMC";
                }
            }
        } catch (Exception ignored) {
        } finally {
            try { if (br != null) br.close(); } catch (Exception ignored) {}
        }
        return "SELinux / OS নিরাপত্তায় লক করা";
    }

    private String inferFlashTier(double writeMb, double readMb, String busType) {
        if ("UFS".equals(busType)) {
            if (writeMb >= 450 && readMb >= 900) return "UFS 3.x / 4.0 মানের (বেঞ্চমার্ক)";
            if (writeMb >= 180 && readMb >= 450) return "UFS 2.1 / 2.2 মানের (বেঞ্চমার্ক)";
            return "UFS 2.0 / 2.1 মানের (বেঞ্চমার্ক)";
        }
        if ("eMMC".equals(busType)) {
            if (writeMb >= 80 && readMb >= 200) return "eMMC 5.1 মানের (বেঞ্চমার্ক)";
            return "eMMC 4.5 / 5.0 মানের (বেঞ্চমার্ক)";
        }
        if (writeMb >= 450 && readMb >= 900) return "সম্ভাব্য UFS 3.x / 4.0 (বেঞ্চমার্ক)";
        if (writeMb >= 180 && readMb >= 450) return "সম্ভাব্য UFS 2.1 / 2.2 (বেঞ্চমার্ক)";
        if (writeMb >= 70 && readMb >= 200) return "সম্ভাব্য eMMC 5.1 / UFS 2.0 (বেঞ্চমার্ক)";
        return "সম্ভাব্য eMMC / ধীর ফ্ল্যাশ (বেঞ্চমার্ক)";
    }

    @JavascriptInterface
    public String runNativeStorageBench(int sizeMb) {
        int clampedMb = Math.max(8, Math.min(128, sizeMb));
        File tmpFile = new File(context.getCacheDir(), "pk_flash_bench.bin");
        int blockSize = 1024 * 1024; // 1 MB chunk
        byte[] writeBuf = new byte[blockSize];
        byte[] readBuf = new byte[blockSize];
        long[] expectedSums = new long[clampedMb];
        int errors = 0;

        try {
            long writeStart = System.nanoTime();
            FileOutputStream fos = new FileOutputStream(tmpFile);
            try {
                for (int m = 0; m < clampedMb; m++) {
                    int seed = (m + 1) * 0x45d9f3b;
                    long sum = 0;
                    for (int i = 0; i < blockSize; i += 4) {
                        seed ^= (seed << 13);
                        seed ^= (seed >>> 17);
                        seed ^= (seed << 5);
                        byte b0 = (byte) (seed & 0xff);
                        byte b1 = (byte) ((seed >>> 8) & 0xff);
                        byte b2 = (byte) ((seed >>> 16) & 0xff);
                        byte b3 = (byte) ((seed >>> 24) & 0xff);
                        writeBuf[i] = b0;
                        writeBuf[i + 1] = b1;
                        writeBuf[i + 2] = b2;
                        writeBuf[i + 3] = b3;
                        if ((i & 63) == 0) {
                            sum = (sum * 31L) + (seed & 0xffffffffL);
                        }
                    }
                    expectedSums[m] = sum;
                    fos.write(writeBuf, 0, blockSize);
                }
                fos.flush();
                fos.getFD().sync(); // Force real flush to eMMC/UFS silicon
            } finally {
                try { fos.close(); } catch (Exception ignored) {}
            }
            double writeSec = Math.max(0.01, (System.nanoTime() - writeStart) / 1_000_000_000.0);
            double writeMbPerSec = Math.round((clampedMb / writeSec) * 10.0) / 10.0;

            long readStart = System.nanoTime();
            java.io.FileInputStream fis = new java.io.FileInputStream(tmpFile);
            try {
                for (int m = 0; m < clampedMb; m++) {
                    int offset = 0;
                    while (offset < blockSize) {
                        int n = fis.read(readBuf, offset, blockSize - offset);
                        if (n <= 0) break;
                        offset += n;
                    }
                    if (offset != blockSize) {
                        errors++;
                        continue;
                    }
                    long sum = 0;
                    for (int i = 0; i < blockSize; i += 64) {
                        long val = ((long) (readBuf[i] & 0xff))
                                | ((long) (readBuf[i + 1] & 0xff) << 8)
                                | ((long) (readBuf[i + 2] & 0xff) << 16)
                                | ((long) (readBuf[i + 3] & 0xff) << 24);
                        sum = (sum * 31L) + val;
                    }
                    if (sum != expectedSums[m]) errors++;
                }
            } finally {
                try { fis.close(); } catch (Exception ignored) {}
            }
            double readSec = Math.max(0.01, (System.nanoTime() - readStart) / 1_000_000_000.0);
            double readMbPerSec = Math.round((clampedMb / readSec) * 10.0) / 10.0;

            // Random 4KB Read / Write benchmark on real flash file (like AndroBench / CPDT)
            double randWriteMb = 0.0;
            double randReadMb = 0.0;
            int randWriteIops = 0;
            int randReadIops = 0;
            java.io.RandomAccessFile raf = null;
            try {
                int randCount = 256; // 256 x 4KB ops (fast & real)
                int k4 = 4096;
                byte[] k4Buf = new byte[k4];
                for (int i = 0; i < k4; i++) k4Buf[i] = (byte) ((i * 37) & 0xff);
                long fileLen = tmpFile.length();
                int maxSlots = Math.max(1, (int) (fileLen / k4));
                java.util.Random rng = new java.util.Random(42L);
                long[] offsets = new long[randCount];
                for (int i = 0; i < randCount; i++) {
                    offsets[i] = (long) rng.nextInt(maxSlots) * k4;
                }

                raf = new java.io.RandomAccessFile(tmpFile, "rw");
                long rwStart = System.nanoTime();
                for (int i = 0; i < randCount; i++) {
                    raf.seek(offsets[i]);
                    raf.write(k4Buf);
                }
                raf.getFD().sync();
                double rwSec = Math.max(0.005, (System.nanoTime() - rwStart) / 1_000_000_000.0);
                randWriteIops = (int) Math.round(randCount / rwSec);
                randWriteMb = Math.round((((randCount * (double) k4) / (1024.0 * 1024.0)) / rwSec) * 100.0) / 100.0;

                byte[] read4k = new byte[k4];
                long rrStart = System.nanoTime();
                for (int i = 0; i < randCount; i++) {
                    raf.seek(offsets[i]);
                    raf.readFully(read4k);
                }
                double rrSec = Math.max(0.005, (System.nanoTime() - rrStart) / 1_000_000_000.0);
                randReadIops = (int) Math.round(randCount / rrSec);
                randReadMb = Math.round((((randCount * (double) k4) / (1024.0 * 1024.0)) / rrSec) * 100.0) / 100.0;
            } catch (Exception ignored) {
            } finally {
                try { if (raf != null) raf.close(); } catch (Exception ignored) {}
            }

            String bootDev = readSystemProp("ro.boot.bootdevice");
            String emmcModel = readFirstSysFile(new String[]{
                "/sys/block/mmcblk0/device/name",
                "/sys/class/block/sda/device/model",
                "/sys/block/sda/device/model"
            });
            String busType = detectStorageBusType(bootDev, emmcModel);

            JSONObject out = new JSONObject();
            out.put("sizeMb", clampedMb);
            out.put("writeMbPerSec", writeMbPerSec);
            out.put("readMbPerSec", readMbPerSec);
            out.put("randWriteMbPerSec", randWriteMb);
            out.put("randReadMbPerSec", randReadMb);
            out.put("randWriteIops", randWriteIops);
            out.put("randReadIops", randReadIops);
            out.put("errors", errors);
            out.put("busType", busType);
            out.put("inferredTier", inferFlashTier(writeMbPerSec, readMbPerSec, busType));
            return out.toString();
        } catch (Exception e) {
            return "{}";
        } finally {
            try {
                if (tmpFile.exists()) tmpFile.delete();
            } catch (Exception ignored) {}
        }
    }

    @JavascriptInterface
    public String runNativeRamBench(int sizeMb) {
        int clampedMb = Math.max(8, Math.min(64, sizeMb));
        int wordCount = (clampedMb * 1024 * 1024) / 4;
        int errors = 0;
        try {
            int[] buf = new int[wordCount];

            // Sequential Write pass (two alternating bit-flip patterns)
            long wStart = System.nanoTime();
            for (int i = 0; i < wordCount; i++) {
                buf[i] = 0xAA55AA55 ^ (i & 0xFF);
            }
            for (int i = 0; i < wordCount; i++) {
                buf[i] = 0x55AA55AA ^ (i & 0xFF);
            }
            double wSec = Math.max(0.005, (System.nanoTime() - wStart) / 1_000_000_000.0);
            double writeMbPerSec = Math.round(((clampedMb * 2.0) / wSec) * 10.0) / 10.0;

            // Sequential Read + bit-flip integrity verification
            long rStart = System.nanoTime();
            long checksum = 0;
            for (int i = 0; i < wordCount; i++) {
                int v = buf[i];
                if (v != (0x55AA55AA ^ (i & 0xFF))) {
                    errors++;
                }
                checksum += v;
            }
            double rSec = Math.max(0.005, (System.nanoTime() - rStart) / 1_000_000_000.0);
            double readMbPerSec = Math.round((clampedMb / rSec) * 10.0) / 10.0;

            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            if (am != null) am.getMemoryInfo(mi);

            JSONObject out = new JSONObject();
            out.put("sizeMb", clampedMb);
            out.put("writeMbPerSec", writeMbPerSec);
            out.put("readMbPerSec", readMbPerSec);
            out.put("errors", errors);
            out.put("ramTotalMb", mi.totalMem / (1024L * 1024L));
            out.put("ramAvailMb", mi.availMem / (1024L * 1024L));
            out.put("checksum", checksum);
            return out.toString();
        } catch (OutOfMemoryError oom) {
            return "{\"error\":\"oom\"}";
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public String getHardwareSnapshot() {
        try {
            JSONObject json = new JSONObject();

            json.put("isNativeApp", true);
            json.put("brand", Build.BRAND != null ? Build.BRAND : "Unknown");
            json.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "Unknown");
            json.put("model", Build.MODEL != null ? Build.MODEL : "Unknown");
            json.put("device", Build.DEVICE != null ? Build.DEVICE : "Unknown");
            json.put("board", Build.BOARD != null ? Build.BOARD : "Unknown");
            json.put("hardware", Build.HARDWARE != null ? Build.HARDWARE : "Unknown");
            String soc = Build.HARDWARE != null ? Build.HARDWARE : "Unknown";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && Build.SOC_MODEL != null && !Build.SOC_MODEL.isEmpty()) {
                soc = Build.SOC_MODEL;
            }
            json.put("socModel", soc);
            json.put("androidVersion", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "Unknown");
            json.put("sdkInt", Build.VERSION.SDK_INT);
            String secPatch = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Build.VERSION.SECURITY_PATCH != null)
                ? Build.VERSION.SECURITY_PATCH
                : "Unknown";
            json.put("securityPatch", secPatch);

            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo memInfo = new ActivityManager.MemoryInfo();
            if (am != null) am.getMemoryInfo(memInfo);
            json.put("ramTotalMb", memInfo.totalMem / (1024L * 1024L));
            json.put("ramAvailMb", memInfo.availMem / (1024L * 1024L));

            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            double totalGb = Math.round((stat.getTotalBytes() / (1024.0 * 1024.0 * 1024.0)) * 100.0) / 100.0;
            double freeGb = Math.round((stat.getAvailableBytes() / (1024.0 * 1024.0 * 1024.0)) * 100.0) / 100.0;
            json.put("storageTotalGb", totalGb);
            json.put("storageFreeGb", freeGb);

            String bootDevice = readSystemProp("ro.boot.bootdevice");
            String emmcModel = readFirstSysFile(new String[]{
                "/sys/class/block/sda/device/model",
                "/sys/block/sda/device/model",
                "/sys/block/mmcblk0/device/name",
                "/sys/class/block/mmcblk0/device/name",
                "/sys/devices/platform/bootdevice/mmc_host/mmc0/mmc0:0001/name"
            });
            String storageVendor = readFirstSysFile(new String[]{
                "/sys/class/block/sda/device/vendor",
                "/sys/block/sda/device/vendor",
                "/sys/block/mmcblk0/device/manfid",
                "/sys/class/block/mmcblk0/device/manfid"
            });
            String storageRev = readFirstSysFile(new String[]{
                "/sys/class/block/sda/device/spec_version",
                "/sys/class/block/sda/device/rev",
                "/sys/block/sda/device/rev",
                "/sys/block/mmcblk0/device/rev",
                "/sys/block/mmcblk0/device/hwrev"
            });
            String emmcCid = readFirstSysFile(new String[]{
                "/sys/block/mmcblk0/device/cid",
                "/sys/class/block/mmcblk0/device/cid"
            });
            String busType = detectStorageBusType(bootDevice, emmcModel);

            json.put("storageBusType", busType);
            json.put("storageBootDevice", !bootDevice.isEmpty() ? bootDevice : "SELinux / OS নিরাপত্তায় লক করা");
            json.put("storageVendor", storageVendor);
            json.put("storageRev", storageRev);
            json.put("emmcOrUfsModel", emmcModel);
            json.put("emmcCid", emmcCid);

            Intent batIntent = context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            int level = batIntent != null ? batIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) : -1;
            int scale = batIntent != null ? batIntent.getIntExtra(BatteryManager.EXTRA_SCALE, 100) : 100;
            int pct = (level >= 0 && scale > 0) ? (level * 100) / scale : -1;
            int tempTenths = batIntent != null ? batIntent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) : 0;
            int voltageMv = batIntent != null ? batIntent.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) : 0;
            int health = batIntent != null ? batIntent.getIntExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_UNKNOWN) : BatteryManager.BATTERY_HEALTH_UNKNOWN;
            int status = batIntent != null ? batIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1) : -1;
            String tech = batIntent != null ? batIntent.getStringExtra(BatteryManager.EXTRA_TECHNOLOGY) : "Li-ion";

            BatteryManager bm = (BatteryManager) context.getSystemService(Context.BATTERY_SERVICE);
            int currentUa = bm != null ? bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW) : 0;
            Object currentMa = (currentUa != Integer.MIN_VALUE && currentUa != 0) ? (currentUa / 1000) : JSONObject.NULL;

            json.put("batteryLevel", pct);
            json.put("batteryTempC", tempTenths / 10.0);
            json.put("batteryVoltageMv", voltageMv);
            json.put("batteryHealth", batteryHealthText(health));
            json.put("batteryTech", tech != null ? tech : "Li-ion");
            json.put("batteryCurrentMa", currentMa);
            json.put("batteryCharging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);

            JSONArray hzArr = new JSONArray();
            try {
                Display display = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    display = context.getDisplay();
                } else {
                    WindowManager wm = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
                    if (wm != null) display = wm.getDefaultDisplay();
                }
                if (display != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    List<Integer> unique = new ArrayList<>();
                    for (Display.Mode m : display.getSupportedModes()) {
                        int hz = Math.round(m.getRefreshRate());
                        if (!unique.contains(hz)) unique.add(hz);
                    }
                    Collections.sort(unique);
                    for (Integer hz : unique) hzArr.put(hz);
                }
            } catch (Exception ignored) {}
            json.put("displayModesHz", hzArr);

            JSONArray sArr = new JSONArray();
            SensorManager sm = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
            if (sm != null) {
                List<Sensor> list = sm.getSensorList(Sensor.TYPE_ALL);
                int max = Math.min(40, list.size());
                for (int i = 0; i < max; i++) {
                    Sensor s = list.get(i);
                    JSONObject obj = new JSONObject();
                    obj.put("name", s.getName() != null ? s.getName() : "Unknown");
                    obj.put("vendor", s.getVendor() != null ? s.getVendor() : "Unknown");
                    obj.put("type", s.getType());
                    obj.put("powerMa", Math.round(s.getPower() * 100.0) / 100.0);
                    sArr.put(obj);
                }
            }
            json.put("sensors", sArr);

            int camCount = 0;
            try {
                CameraManager cm = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
                if (cm != null) camCount = cm.getCameraIdList().length;
            } catch (Exception ignored) {}
            json.put("cameraCount", camCount);

            return json.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public String getChargerTelemetry() {
        try {
            JSONObject out = new JSONObject();
            Intent bat = context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            int level = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) : -1;
            int scale = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_SCALE, 100) : 100;
            int pct = (level >= 0 && scale > 0) ? (level * 100) / scale : -1;
            int tempTenths = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) : 0;
            int voltageMv = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) : 0;
            int plugged = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) : 0;
            int status = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_STATUS, -1) : -1;
            int health = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_UNKNOWN) : BatteryManager.BATTERY_HEALTH_UNKNOWN;

            BatteryManager bm = (BatteryManager) context.getSystemService(Context.BATTERY_SERVICE);
            int currentUa = bm != null ? bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW) : 0;
            int avgUa = bm != null ? bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_AVERAGE) : 0;

            boolean hasCurrent = currentUa != Integer.MIN_VALUE && currentUa != 0;
            // Some phones report mA instead of uA; normalize safely
            double rawMa = hasCurrent ? currentUa / 1000.0 : 0.0;
            if (hasCurrent && Math.abs(currentUa) < 15000 && Math.abs(currentUa) > 10) {
                rawMa = currentUa;
            }
            double absMa = Math.abs(rawMa);
            double watts = (voltageMv > 0 && hasCurrent)
                ? Math.round(((voltageMv / 1000.0) * (absMa / 1000.0)) * 100.0) / 100.0
                : 0.0;

            double avgMa = (avgUa != Integer.MIN_VALUE && avgUa != 0)
                ? (Math.abs(avgUa) < 15000 && Math.abs(avgUa) > 10 ? Math.abs(avgUa) : Math.abs(avgUa / 1000.0))
                : 0.0;

            String pluggedText = "ডিসচার্জিং (ব্যাটারি)";
            if (plugged == BatteryManager.BATTERY_PLUGGED_AC) pluggedText = "AC চার্জার";
            else if (plugged == BatteryManager.BATTERY_PLUGGED_USB) pluggedText = "USB পোর্ট";
            else if (plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS) pluggedText = "ওয়্যারলেস চার্জার";

            boolean isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL || plugged > 0;

            out.put("level", pct);
            out.put("tempC", Math.round((tempTenths / 10.0) * 10.0) / 10.0);
            out.put("voltageMv", voltageMv);
            out.put("currentMa", hasCurrent ? Math.round(rawMa) : JSONObject.NULL);
            out.put("avgCurrentMa", avgMa > 0 ? Math.round(avgMa) : JSONObject.NULL);
            out.put("watts", hasCurrent ? watts : JSONObject.NULL);
            out.put("pluggedType", pluggedText);
            out.put("charging", isCharging);
            out.put("health", batteryHealthText(health));
            out.put("full", status == BatteryManager.BATTERY_STATUS_FULL);
            return out.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private String networkTypeLabel(int type) {
        switch (type) {
            case TelephonyManager.NETWORK_TYPE_NR: return "5G (NR)";
            case TelephonyManager.NETWORK_TYPE_LTE: return "4G (LTE)";
            case TelephonyManager.NETWORK_TYPE_HSPAP:
            case TelephonyManager.NETWORK_TYPE_HSPA:
            case TelephonyManager.NETWORK_TYPE_UMTS: return "3G (HSPA/UMTS)";
            case TelephonyManager.NETWORK_TYPE_EDGE:
            case TelephonyManager.NETWORK_TYPE_GPRS: return "2G (EDGE/GPRS)";
            default: return "অজানা / ডেটা বন্ধ";
        }
    }

    @JavascriptInterface
    public String getNetworkLabSnapshot() {
        try {
            JSONObject out = new JSONObject();

            // Connectivity transport
            String transport = "অফলাইন";
            try {
                ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
                    if (caps != null) {
                        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) transport = "Wi-Fi";
                        else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) transport = "মোবাইল ডেটা";
                        else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) transport = "Ethernet";
                        else transport = "সংযুক্ত";
                    }
                }
            } catch (Exception ignored) {}
            out.put("activeTransport", transport);

            // Airplane Mode
            boolean airplane = false;
            try {
                airplane = Settings.Global.getInt(context.getContentResolver(), Settings.Global.AIRPLANE_MODE_ON, 0) != 0;
            } catch (Exception ignored) {}
            out.put("airplaneMode", airplane);

            // Wi-Fi
            boolean wifiEnabled = false;
            boolean wifiConnected = false;
            int wifiLinkMbps = -1;
            int wifiFreqMhz = -1;
            int wifiRssiDbm = -127;
            try {
                WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    wifiEnabled = wm.isWifiEnabled();
                    WifiInfo info = wm.getConnectionInfo();
                    if (info != null && info.getNetworkId() != -1) {
                        wifiConnected = true;
                        wifiLinkMbps = info.getLinkSpeed();
                        wifiFreqMhz = info.getFrequency();
                        wifiRssiDbm = info.getRssi();
                    }
                }
            } catch (Exception ignored) {}
            out.put("wifiEnabled", wifiEnabled);
            out.put("wifiConnected", wifiConnected);
            out.put("wifiLinkMbps", wifiLinkMbps);
            out.put("wifiFreqMhz", wifiFreqMhz);
            out.put("wifiRssiDbm", wifiRssiDbm);

            // Cellular / SIM
            int simCount = 0;
            String carrierName = "পাওয়া যায়নি";
            String netType = "—";
            Object cellularDbm = JSONObject.NULL;
            try {
                TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
                if (tm != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        simCount = tm.getActiveModemCount();
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        simCount = tm.getPhoneCount();
                    } else {
                        simCount = 1;
                    }
                    String op = tm.getNetworkOperatorName();
                    if (op != null && !op.trim().isEmpty()) carrierName = op.trim();
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                            netType = networkTypeLabel(tm.getDataNetworkType());
                        }
                    } catch (SecurityException ignored) {
                        netType = "পারমিশন প্রয়োজন";
                    }
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            SignalStrength ss = tm.getSignalStrength();
                            if (ss != null) {
                                List<CellSignalStrength> list = ss.getCellSignalStrengths();
                                if (list != null && !list.isEmpty()) {
                                    int dbm = list.get(0).getDbm();
                                    if (dbm < 0 && dbm > -150) cellularDbm = dbm;
                                }
                            }
                        }
                    } catch (Exception ignored) {}
                }
            } catch (Exception ignored) {}
            out.put("simCount", simCount);
            out.put("carrierName", carrierName);
            out.put("networkType", netType);
            out.put("cellularDbm", cellularDbm);

            // Bluetooth
            boolean btSupported = false;
            boolean btEnabled = false;
            try {
                BluetoothManager btm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
                BluetoothAdapter bta = btm != null ? btm.getAdapter() : null;
                if (bta != null) {
                    btSupported = true;
                    btEnabled = bta.isEnabled();
                }
            } catch (Exception ignored) {}
            out.put("btSupported", btSupported);
            out.put("btEnabled", btEnabled);

            // NFC
            boolean nfcSupported = false;
            boolean nfcEnabled = false;
            try {
                NfcAdapter nfc = NfcAdapter.getDefaultAdapter(context);
                if (nfc != null) {
                    nfcSupported = true;
                    nfcEnabled = nfc.isEnabled();
                }
            } catch (Exception ignored) {}
            out.put("nfcSupported", nfcSupported);
            out.put("nfcEnabled", nfcEnabled);

            // GPS
            boolean gpsSupported = false;
            boolean gpsEnabled = false;
            try {
                PackageManager pm = context.getPackageManager();
                gpsSupported = pm != null && pm.hasSystemFeature(PackageManager.FEATURE_LOCATION_GPS);
                LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
                if (lm != null) {
                    gpsEnabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
                }
            } catch (Exception ignored) {}
            out.put("gpsSupported", gpsSupported);
            out.put("gpsEnabled", gpsEnabled);

            return out.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public boolean vibratePattern(String mode) {
        try {
            Vibrator vib = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vib = vm.getDefaultVibrator();
            } else {
                vib = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vib == null || !vib.hasVibrator()) return false;

            if ("stop".equals(mode)) {
                vib.cancel();
                return true;
            }

            long[] pattern;
            switch (mode != null ? mode : "short") {
                case "double":
                    pattern = new long[]{0, 90, 80, 90};
                    break;
                case "heavy":
                    pattern = new long[]{0, 550};
                    break;
                case "pulse":
                    pattern = new long[]{0, 120, 70, 120, 70, 120, 70, 180};
                    break;
                case "sos":
                    pattern = new long[]{0, 90, 60, 90, 60, 90, 140, 260, 60, 260, 60, 260, 140, 90, 60, 90, 60, 90};
                    break;
                default:
                    pattern = new long[]{0, 110};
                    break;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib.vibrate(VibrationEffect.createWaveform(pattern, -1));
            } else {
                vib.vibrate(pattern, -1);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public String getSecurityCheck() {
        try {
            JSONObject out = new JSONObject();
            JSONArray indicators = new JSONArray();

            // 1. Check common root binaries
            String[] suPaths = new String[]{
                "/system/bin/su",
                "/system/xbin/su",
                "/sbin/su",
                "/system/sd/xbin/su",
                "/system/bin/failsafe/su",
                "/data/local/su",
                "/data/local/bin/su",
                "/data/local/xbin/su",
                "/su/bin/su"
            };
            boolean hasSu = false;
            for (String p : suPaths) {
                try {
                    if (new File(p).exists()) {
                        hasSu = true;
                        indicators.put("Root বাইনারি পাওয়া গেছে: " + p);
                    }
                } catch (Exception ignored) {}
            }

            // 2. Check root management packages
            String[] rootPkgs = new String[]{
                "com.topjohnwu.magisk",
                "eu.chainfire.supersu",
                "com.koushikdutta.superuser",
                "com.noshufou.android.su",
                "me.weishu.kernelsu"
            };
            PackageManager pm = context.getPackageManager();
            boolean hasRootApp = false;
            for (String pkg : rootPkgs) {
                try {
                    if (pm != null) {
                        pm.getPackageInfo(pkg, 0);
                        hasRootApp = true;
                        indicators.put("Root ম্যানেজার অ্যাপ শনাক্ত: " + pkg);
                    }
                } catch (Exception ignored) {}
            }

            // 3. Build tags (test-keys hints custom/unsigned ROM)
            String tags = Build.TAGS != null ? Build.TAGS : "";
            boolean testKeys = tags.contains("test-keys");
            if (testKeys) {
                indicators.put("কাস্টম/আনসাইনড বিল্ড ট্যাগ (test-keys)");
            }

            // 4. Developer Options & USB Debugging (ADB)
            boolean devEnabled = false;
            boolean adbEnabled = false;
            try {
                devEnabled = Settings.Global.getInt(context.getContentResolver(), Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) != 0;
            } catch (Exception ignored) {}
            try {
                adbEnabled = Settings.Global.getInt(context.getContentResolver(), Settings.Global.ADB_ENABLED, 0) != 0;
            } catch (Exception ignored) {}
            if (adbEnabled) {
                indicators.put("USB Debugging (ADB) চালু আছে");
            }

            // 5. Emulator / Virtual device check
            String fingerprint = Build.FINGERPRINT != null ? Build.FINGERPRINT.toLowerCase(Locale.ROOT) : "";
            String model = Build.MODEL != null ? Build.MODEL.toLowerCase(Locale.ROOT) : "";
            String brand = Build.BRAND != null ? Build.BRAND.toLowerCase(Locale.ROOT) : "";
            boolean isEmulator = fingerprint.startsWith("generic")
                || fingerprint.contains("vbox")
                || fingerprint.contains("test-keys") && model.contains("sdk")
                || model.contains("emulator")
                || model.contains("android sdk built for")
                || (brand.startsWith("generic") && Build.DEVICE != null && Build.DEVICE.toLowerCase(Locale.ROOT).startsWith("generic"));
            if (isEmulator) {
                indicators.put("ভার্চুয়াল ডিভাইস / এমুলেটর ফিঙ্গারপ্রিন্ট");
            }

            // 6. Verified boot state hint (best-effort)
            String bootState = readSystemProp("ro.boot.verifiedbootstate");
            String flashLocked = readSystemProp("ro.boot.flash.locked");
            if ("orange".equalsIgnoreCase(bootState) || "0".equals(flashLocked)) {
                indicators.put("Bootloader আনলকড ইঙ্গিত (" + (bootState.isEmpty() ? "flash.locked=0" : bootState) + ")");
            }

            // 7. Debuggable build note (normal for dev/debug APK)
            boolean debuggableApp = false;
            try {
                ApplicationInfo ai = context.getApplicationInfo();
                debuggableApp = (ai.flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            } catch (Exception ignored) {}

            int riskScore = 0;
            if (hasSu || hasRootApp) riskScore += 55;
            if (testKeys) riskScore += 20;
            if (isEmulator) riskScore += 25;
            if ("orange".equalsIgnoreCase(bootState) || "0".equals(flashLocked)) riskScore += 35;
            if (adbEnabled) riskScore += 15;
            else if (devEnabled) riskScore += 5;
            if (riskScore > 100) riskScore = 100;

            String riskLevel = riskScore >= 40 ? "উচ্চ ঝুঁকি" : riskScore >= 15 ? "মাঝারি সতর্কতা" : "নিরাপদ";

            out.put("isRootedHint", hasSu || hasRootApp);
            out.put("devOptionsEnabled", devEnabled);
            out.put("usbDebuggingEnabled", adbEnabled);
            out.put("testKeysBuild", testKeys);
            out.put("isEmulator", isEmulator);
            out.put("verifiedBootState", !bootState.isEmpty() ? bootState : "OS-লকড");
            out.put("bootloaderUnlockedHint", "orange".equalsIgnoreCase(bootState) || "0".equals(flashLocked));
            out.put("debuggableApp", debuggableApp);
            out.put("riskScore", riskScore);
            out.put("riskLevel", riskLevel);
            out.put("indicators", indicators);
            return out.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void setBiometricEvent(String state, String message) {
        try {
            long latency = bioStartMs > 0 ? Math.max(0, System.currentTimeMillis() - bioStartMs) : 0;
            JSONObject obj = new JSONObject();
            obj.put("state", state);
            obj.put("message", message != null ? message : "");
            obj.put("latencyMs", "success".equals(state) ? latency : 0);
            obj.put("timestamp", System.currentTimeMillis());
            lastBiometricJson = obj.toString();
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String getBiometricStatus() {
        try {
            JSONObject out = new JSONObject();
            PackageManager pm = context.getPackageManager();
            boolean hasFpFeature = pm != null && pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
            boolean hasFaceFeature = false;
            boolean hasIrisFeature = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm != null) {
                hasFaceFeature = pm.hasSystemFeature(PackageManager.FEATURE_FACE);
                hasIrisFeature = pm.hasSystemFeature(PackageManager.FEATURE_IRIS);
            }

            boolean fpHardware = hasFpFeature;
            boolean fpEnrolled = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    FingerprintManager fm = (FingerprintManager) context.getSystemService(Context.FINGERPRINT_SERVICE);
                    if (fm != null) {
                        if (fm.isHardwareDetected()) fpHardware = true;
                        fpEnrolled = fm.hasEnrolledFingerprints();
                    }
                } catch (Exception ignored) {}
            }

            String statusText;
            if (!fpHardware) {
                statusText = "এই ডিভাইসে ফিঙ্গারপ্রিন্ট হার্ডওয়্যার শনাক্ত হয়নি";
            } else if (!fpEnrolled) {
                statusText = "সেন্সর আছে, তবে ফোনে কোনো ফিঙ্গারপ্রিন্ট সেট করা নেই";
            } else {
                statusText = "ফিঙ্গারপ্রিন্ট সেন্সর প্রস্তুত ও সক্রিয়";
            }

            out.put("hasFingerprintHardware", fpHardware);
            out.put("isEnrolled", fpEnrolled);
            out.put("hasFaceHardware", hasFaceFeature);
            out.put("hasIrisHardware", hasIrisFeature);
            out.put("sdkInt", Build.VERSION.SDK_INT);
            out.put("statusText", statusText);
            return out.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public void triggerFingerprintTest() {
        mainHandler.post(() -> {
            try {
                if (bioCancel != null) {
                    try { bioCancel.cancel(); } catch (Exception ignored) {}
                }
                bioCancel = new CancellationSignal();
                bioStartMs = System.currentTimeMillis();
                setBiometricEvent("listening", "ফিঙ্গারপ্রিন্ট সেন্সরে আঙুল দিন...");

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    BiometricPrompt.Builder builder = new BiometricPrompt.Builder(context)
                        .setTitle("ফোন খাঁটি — ফিঙ্গারপ্রিন্ট টেস্ট")
                        .setSubtitle("আপনার ফোনের ফিঙ্গারপ্রিন্ট বা বায়োমেট্রিক সেন্সরে আঙুল দিন")
                        .setNegativeButton("বাতিল", context.getMainExecutor(), new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                setBiometricEvent("cancelled", "ব্যবহারকারী টেস্ট বাতিল করেছেন");
                            }
                        });
                    BiometricPrompt prompt = builder.build();
                    prompt.authenticate(bioCancel, context.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            setBiometricEvent("success", "ফিঙ্গারপ্রিন্ট সফলভাবে শনাক্ত হয়েছে!");
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            setBiometricEvent("failed", "ফিঙ্গারপ্রিন্ট মেলেনি — আবার চেষ্টা করুন");
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence errString) {
                            String msg = errString != null ? errString.toString() : "বায়োমেট্রিক ত্রুটি";
                            setBiometricEvent("error", msg);
                        }
                    });
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    FingerprintManager fm = (FingerprintManager) context.getSystemService(Context.FINGERPRINT_SERVICE);
                    if (fm == null || !fm.isHardwareDetected()) {
                        setBiometricEvent("error", "এই ফোনে ফিঙ্গারপ্রিন্ট সেন্সর পাওয়া যায়নি");
                        return;
                    }
                    if (!fm.hasEnrolledFingerprints()) {
                        setBiometricEvent("error", "ফোনের সেটিংস থেকে অন্তত ১টি ফিঙ্গারপ্রিন্ট যোগ করুন");
                        return;
                    }
                    fm.authenticate(null, bioCancel, 0, new FingerprintManager.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(FingerprintManager.AuthenticationResult result) {
                            setBiometricEvent("success", "ফিঙ্গারপ্রিন্ট সফলভাবে শনাক্ত হয়েছে!");
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            setBiometricEvent("failed", "ফিঙ্গারপ্রিন্ট মেলেনি — আবার চেষ্টা করুন");
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence errString) {
                            String msg = errString != null ? errString.toString() : "বায়োমেট্রিক ত্রুটি";
                            setBiometricEvent("error", msg);
                        }
                    }, null);
                } else {
                    setBiometricEvent("error", "এই Android ভার্সনে ফিঙ্গারপ্রিন্ট API সাপোর্টেড নয়");
                }
            } catch (Exception e) {
                setBiometricEvent("error", "সেন্সর চালু করা যায়নি: " + e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public String getBiometricLastResult() {
        return lastBiometricJson;
    }

    @JavascriptInterface
    public void cancelFingerprintTest() {
        mainHandler.post(() -> {
            try {
                if (bioCancel != null) {
                    bioCancel.cancel();
                    bioCancel = null;
                }
                setBiometricEvent("cancelled", "টেস্ট বাতিল করা হয়েছে");
            } catch (Exception ignored) {}
        });
    }

    @JavascriptInterface
    public boolean startShareServer() {
        return shareServer != null && shareServer.start();
    }

    @JavascriptInterface
    public void stopShareServer() {
        if (shareServer != null) shareServer.stop();
    }

    @JavascriptInterface
    public String getShareServerStatus() {
        return shareServer != null ? shareServer.getStatusJson() : "{\"running\":false}";
    }

    @JavascriptInterface
    public boolean openShareFilePicker() {
        if (context instanceof MainActivity) {
            ((MainActivity) context).launchShareFilePicker();
            return true;
        }
        return false;
    }

    @JavascriptInterface
    public void removeSharedFile(int id) {
        if (shareServer != null) shareServer.removeSharedFile(id);
    }

    @JavascriptInterface
    public void clearSharedFiles() {
        if (shareServer != null) shareServer.clearSharedFiles();
    }

    @JavascriptInterface
    public void scanShareRadar() {
        if (shareServer != null) shareServer.scanNearbyPeers();
    }

    @JavascriptInterface
    public void setShareDeviceName(String name) {
        if (shareServer != null) shareServer.setDeviceName(name);
    }

    @JavascriptInterface
    public String connectSharePeer(String ipOrUrl) {
        return shareServer != null ? shareServer.connectPeerByInput(ipOrUrl) : "{\"ok\":false}";
    }

    @JavascriptInterface
    public String fetchPeerFiles(String peerUrl) {
        return shareServer != null ? shareServer.fetchPeerFilesJson(peerUrl) : "{\"ok\":false,\"sharedFiles\":[]}";
    }

    @JavascriptInterface
    public boolean sendFilesToPeer(String peerUrl) {
        return shareServer != null && shareServer.sendSharedFilesToPeer(peerUrl);
    }

    @JavascriptInterface
    public boolean pullFileFromPeer(String peerUrl, int fileId, String fileName) {
        return shareServer != null && shareServer.pullFileFromPeer(peerUrl, fileId, fileName);
    }

    @JavascriptInterface
    public boolean startLocalHotspot() {
        if (context instanceof MainActivity) {
            ((MainActivity) context).requestHotspotAndStart();
            return true;
        }
        return shareServer != null && shareServer.startLocalHotspot();
    }

    @JavascriptInterface
    public void stopLocalHotspot() {
        if (shareServer != null) shareServer.stopLocalHotspot();
    }

    @JavascriptInterface
    public void openHotspotSettings() {
        if (context instanceof MainActivity) {
            ((MainActivity) context).openHotspotSettings();
        }
    }

    @JavascriptInterface
    public void openWifiSettings() {
        if (context instanceof MainActivity) {
            ((MainActivity) context).openWifiSettings();
        }
    }

    @JavascriptInterface
    public void openWifiPanel() {
        if (context instanceof MainActivity) {
            ((MainActivity) context).openWifiPanel();
        }
    }

    @JavascriptInterface
    public boolean openTypedFilePicker(String mimeType) {
        if (context instanceof MainActivity) {
            ((MainActivity) context).launchTypedFilePicker(mimeType);
            return true;
        }
        return false;
    }

    @JavascriptInterface
    public String listInstalledApps() {
        return shareServer != null ? shareServer.listInstalledAppsJson() : "[]";
    }

    @JavascriptInterface
    public boolean addInstalledAppApk(String packageName) {
        return shareServer != null && shareServer.addInstalledAppApk(packageName);
    }

    @JavascriptInterface
    public void removeSharedByPackage(String packageName) {
        if (shareServer != null) shareServer.removeSharedByPackage(packageName);
    }

    @JavascriptInterface
    public String getAppIconDataUrl(String packageName) {
        return shareServer != null ? shareServer.getAppIconDataUrl(packageName) : "";
    }

    @JavascriptInterface
    public boolean startReceiveMode() {
        if (context instanceof MainActivity) {
            ((MainActivity) context).requestReceiveAndScan();
            return true;
        }
        if (shareServer != null) {
            shareServer.start();
            shareServer.scanNearbyPeers();
            return true;
        }
        return false;
    }

    @JavascriptInterface
    public boolean connectToHotspotWifi(String ssid, String password) {
        return shareServer != null && shareServer.connectToHotspotWifi(ssid, password);
    }

    @JavascriptInterface
    public void disconnectJoinedHotspot() {
        if (shareServer != null) shareServer.disconnectJoinedHotspot();
    }

    @JavascriptInterface
    public boolean requestCameraPermission() {
        if (context instanceof MainActivity) {
            return ((MainActivity) context).requestCameraPermission();
        }
        return true;
    }

    @JavascriptInterface
    public boolean connectToHotspotWifiAndSend(String ssid, String password, boolean autoSend) {
        return shareServer != null && shareServer.connectToHotspotWifiAndSend(ssid, password, autoSend);
    }

    @JavascriptInterface
    public boolean requestAllSharePermissions() {
        if (context instanceof MainActivity) {
            return ((MainActivity) context).requestAllSharePermissions();
        }
        return true;
    }

    @JavascriptInterface
    public int getMissingPermissionsCount() {
        if (context instanceof MainActivity) {
            return ((MainActivity) context).getMissingPermissionsCount();
        }
        return 0;
    }

    @JavascriptInterface
    public void setKeepScreenOn(boolean keepOn) {
        if (context instanceof MainActivity) {
            ((MainActivity) context).setKeepScreenOn(keepOn);
        }
    }
}
