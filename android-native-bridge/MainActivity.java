package com.phonekhati.app;

import android.Manifest;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static final int REQ_PICK_SHARE_FILES = 4099;
    public static final int REQ_HOTSPOT_PERMS = 4100;
    public static final int REQ_CAMERA_PERM = 4102;
    private PhoneKhatiNativeBridge nativeBridge;
    private PhoneKhatiShareServer shareServer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Native dark obsidian system bars matching the app canvas (#060A10)
        Window window = getWindow();
        int obsidian = Color.parseColor("#060A10");
        window.setStatusBarColor(obsidian);
        window.setNavigationBarColor(obsidian);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = window.getInsetsController();
            if (ctrl != null) {
                ctrl.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
                ctrl.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        }

        shareServer = new PhoneKhatiShareServer(this);

        // Tune embedded WebView for true native feel & offline audio/voice playback
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(obsidian);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);

            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);

            nativeBridge = new PhoneKhatiNativeBridge(this, shareServer);
            webView.addJavascriptInterface(nativeBridge, "PhoneKhatiNative");
        }
    }

    public void launchShareFilePicker() {
        launchTypedFilePicker("*/*");
    }

    public void launchTypedFilePicker(final String mimeType) {
        runOnUiThread(() -> {
            try {
                String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "*/*";
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(safeMime);
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(intent, REQ_PICK_SHARE_FILES);
            } catch (Exception ignored) {}
        });
    }

    public static final int REQ_RECEIVE_PERMS = 4101;
    public static final int REQ_ALL_SHARE_PERMS = 4103;

    private String[] getMissingSharePermissions(boolean includeHotspot) {
        java.util.List<String> list = new java.util.ArrayList<>();
        if (includeHotspot || Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES) != PackageManager.PERMISSION_GRANTED) {
                    list.add(Manifest.permission.NEARBY_WIFI_DEVICES);
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    list.add(Manifest.permission.ACCESS_FINE_LOCATION);
                }
                if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    list.add(Manifest.permission.ACCESS_COARSE_LOCATION);
                }
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.BLUETOOTH_SCAN);
            }
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.BLUETOOTH_CONNECT);
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.READ_MEDIA_IMAGES);
            }
            if (checkSelfPermission(Manifest.permission.READ_MEDIA_VIDEO) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.READ_MEDIA_VIDEO);
            }
            if (checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.READ_MEDIA_AUDIO);
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
                if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    list.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
                }
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                list.add(Manifest.permission.CAMERA);
            }
        }
        return list.toArray(new String[0]);
    }

    public int getMissingPermissionsCount() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return 0;
        return getMissingSharePermissions(true).length;
    }

    public boolean requestAllSharePermissions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        String[] missing = getMissingSharePermissions(true);
        if (missing.length == 0) return true;
        runOnUiThread(() -> {
            try {
                requestPermissions(missing, REQ_ALL_SHARE_PERMS);
            } catch (Exception ignored) {}
        });
        return false;
    }

    public void setKeepScreenOn(final boolean keepOn) {
        runOnUiThread(() -> {
            try {
                if (keepOn) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            } catch (Exception ignored) {}
        });
    }

    public void requestHotspotAndStart() {
        runOnUiThread(() -> {
            if (shareServer == null) return;
            shareServer.start();
            String[] missing = getMissingSharePermissions(true);
            if (missing.length > 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                requestPermissions(missing, REQ_HOTSPOT_PERMS);
                return;
            }
            shareServer.startLocalHotspot();
        });
    }

    public void requestReceiveAndScan() {
        runOnUiThread(() -> {
            if (shareServer == null) return;
            shareServer.start();
            String[] missing = getMissingSharePermissions(false);
            if (missing.length > 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                requestPermissions(missing, REQ_RECEIVE_PERMS);
                return;
            }
            shareServer.scanNearbyPeers();
        });
    }

    public void openHotspotSettings() {
        runOnUiThread(() -> {
            try {
                Intent intent = new Intent("android.settings.TETHER_SETTINGS");
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_WIRELESS_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(fallback);
                } catch (Exception ignored2) {}
            }
        });
    }

    public void openWifiSettings() {
        runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
        });
    }

    public void openWifiPanel() {
        runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    Intent panel = new Intent(Settings.Panel.ACTION_WIFI);
                    startActivity(panel);
                    return;
                }
            } catch (Exception ignored) {}
            try {
                Intent fallback = new Intent(Settings.ACTION_WIFI_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(fallback);
            } catch (Exception ignored) {}
        });
    }

    public boolean requestCameraPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            return true;
        }
        runOnUiThread(() -> {
            try {
                requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_PERM);
            } catch (Exception ignored) {}
        });
        return false;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (shareServer == null) return;
        if (requestCode == REQ_HOTSPOT_PERMS) {
            shareServer.start();
            shareServer.startLocalHotspot();
        } else if (requestCode == REQ_RECEIVE_PERMS) {
            shareServer.start();
            shareServer.scanNearbyPeers();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_SHARE_FILES && resultCode == RESULT_OK && data != null && shareServer != null) {
            try {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        Uri uri = clip.getItemAt(i).getUri();
                        if (uri != null) shareServer.addSharedUri(uri);
                    }
                } else if (data.getData() != null) {
                    shareServer.addSharedUri(data.getData());
                }
                shareServer.start();
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onDestroy() {
        if (shareServer != null) {
            shareServer.disconnectJoinedHotspot();
            shareServer.stopLocalHotspot();
            shareServer.stop();
        }
        if (nativeBridge != null) {
            nativeBridge.shutdown();
        }
        super.onDestroy();
    }
}
