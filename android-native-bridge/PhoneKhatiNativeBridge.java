package com.phonekhati.app;

import android.app.ActivityManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.hardware.camera2.CameraManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.StatFs;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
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
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingSpeech = null;

    public PhoneKhatiNativeBridge(Context context) {
        this.context = context;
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

            String emmcModel = readFirstSysFile(new String[]{
                "/sys/block/mmcblk0/device/name",
                "/sys/class/block/sda/device/model",
                "/sys/block/sda/device/model",
                "/sys/class/block/mmcblk0/device/name"
            });
            String emmcCid = readFirstSysFile(new String[]{
                "/sys/block/mmcblk0/device/cid",
                "/sys/class/block/mmcblk0/device/cid"
            });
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
}
