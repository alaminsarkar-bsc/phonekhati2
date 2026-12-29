package com.phonekhati.app;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.hardware.camera2.CameraManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.view.Display;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Pure Java Android native bridge exposed to PhoneKhati WebView as window.PhoneKhatiNative.
 * Zero Kotlin Gradle plugin setup required — compiles out of the box with Capacitor Android.
 */
public class PhoneKhatiNativeBridge {
    private final Context context;

    public PhoneKhatiNativeBridge(Context context) {
        this.context = context;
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
            // SELinux restricted on modern Android without root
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

            // 1. Device, Board & SoC Info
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

            // 2. Exact RAM Info
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo memInfo = new ActivityManager.MemoryInfo();
            if (am != null) am.getMemoryInfo(memInfo);
            json.put("ramTotalMb", memInfo.totalMem / (1024L * 1024L));
            json.put("ramAvailMb", memInfo.availMem / (1024L * 1024L));

            // 3. Exact Internal Storage Info
            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            double totalGb = Math.round((stat.getTotalBytes() / (1024.0 * 1024.0 * 1024.0)) * 100.0) / 100.0;
            double freeGb = Math.round((stat.getAvailableBytes() / (1024.0 * 1024.0 * 1024.0)) * 100.0) / 100.0;
            json.put("storageTotalGb", totalGb);
            json.put("storageFreeGb", freeGb);

            // 4. Best-effort eMMC / UFS model & CID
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

            // 5. Detailed Battery Telemetry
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

            // 6. Supported Display Refresh Rates (Hz)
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

            // 7. Physical Sensor Chip Inventory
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

            // 8. Camera Count via Camera2 API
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
