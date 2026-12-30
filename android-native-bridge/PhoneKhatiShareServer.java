package com.phonekhati.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.DhcpInfo;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.RouteInfo;
import android.net.Uri;
import android.net.wifi.SoftApConfiguration;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Ad-free, dual-protocol offline LAN file sharing server for PhoneKhati (SHAREit alternative).
 * Protocol 1: PhoneKhati-to-PhoneKhati Radar Discovery (UDP Broadcast 8788 + active /24 HTTP probe)
 *             with direct native streaming push & pull between apps.
 * Protocol 2: Universal QR Code & Copy-Link Browser Portal (works on ANY phone/PC without the app).
 * Pure Java standard library (zero extra Gradle dependencies).
 */
public class PhoneKhatiShareServer {
    private static final int DISCOVERY_PORT = 8788;
    private static final int[] HTTP_CANDIDATE_PORTS = new int[]{8787, 8789, 8790, 8791, 0};
    private static final int[] PROBE_PORTS = new int[]{8787, 8789, 8790};
    private static final long PEER_TTL_MS = 14000L;
    private static final String PREFS_NAME = "pk_share_prefs";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String KEY_DEVICE_NAME = "device_name";
    private static final String KEY_RADAR_CODE = "radar_code";

    public static class SharedEntry {
        public final int id;
        public final Uri uri;
        public final File file;
        public final String name;
        public final long sizeBytes;
        public final String mime;
        public final String kind;
        public final String packageName;

        public SharedEntry(int id, Uri uri, String name, long sizeBytes, String mime) {
            this(id, uri, null, name, sizeBytes, mime, inferKind(mime, name), "");
        }

        public SharedEntry(int id, Uri uri, File file, String name, long sizeBytes, String mime, String kind, String packageName) {
            this.id = id;
            this.uri = uri;
            this.file = file;
            this.name = name;
            this.sizeBytes = sizeBytes;
            this.mime = mime;
            this.kind = kind != null ? kind : "file";
            this.packageName = packageName != null ? packageName : "";
        }

        private static String inferKind(String mime, String name) {
            String lower = ((mime != null ? mime : "") + " " + (name != null ? name : "")).toLowerCase(Locale.ROOT);
            if (lower.contains("android.package") || lower.endsWith(".apk")) return "app";
            if (lower.contains("image")) return "photo";
            if (lower.contains("video")) return "video";
            if (lower.contains("audio")) return "audio";
            return "file";
        }
    }

    public static class ReceivedEntry {
        public final String name;
        public final long sizeBytes;
        public final String savedAt;

        public ReceivedEntry(String name, long sizeBytes, String savedAt) {
            this.name = name;
            this.sizeBytes = sizeBytes;
            this.savedAt = savedAt;
        }
    }

    public static class PeerEntry {
        public final String deviceId;
        public volatile String deviceName;
        public volatile String model;
        public volatile String code;
        public volatile String ip;
        public volatile int port;
        public volatile int sharedCount;
        public volatile long lastSeenMs;
        public volatile String source;

        public PeerEntry(
            String deviceId,
            String deviceName,
            String model,
            String code,
            String ip,
            int port,
            int sharedCount,
            long lastSeenMs,
            String source
        ) {
            this.deviceId = deviceId;
            this.deviceName = deviceName;
            this.model = model;
            this.code = code;
            this.ip = ip;
            this.port = port;
            this.sharedCount = sharedCount;
            this.lastSeenMs = lastSeenMs;
            this.source = source;
        }

        public String getUrl() {
            return "http://" + ip + ":" + port;
        }
    }

    private final Context context;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final CopyOnWriteArrayList<SharedEntry> sharedFiles = new CopyOnWriteArrayList<>();
    private final CopyOnWriteArrayList<ReceivedEntry> receivedFiles = new CopyOnWriteArrayList<>();
    private final ConcurrentHashMap<String, PeerEntry> peers = new ConcurrentHashMap<>();
    private final AtomicInteger idGen = new AtomicInteger(1);
    private final AtomicLong bytesSent = new AtomicLong(0);
    private final AtomicLong bytesReceived = new AtomicLong(0);
    private final AtomicInteger activeTransfers = new AtomicInteger(0);
    private final AtomicBoolean scanningRadar = new AtomicBoolean(false);

    // Direct app-to-app transfer progress
    private final AtomicBoolean directActive = new AtomicBoolean(false);
    private volatile String directDirection = "";
    private volatile String directLabel = "";
    private volatile int directDoneFiles = 0;
    private volatile int directTotalFiles = 0;
    private volatile int directProgressPct = 0;
    private volatile String directError = "";

    // One-time review summary for the most recent completed send/receive batch
    private final Object completedLock = new Object();
    private volatile long lastCompletedBatchId = 0L;
    private volatile String lastCompletedDirection = "";
    private volatile long lastCompletedAtMs = 0L;
    private final List<ReceivedEntry> lastCompletedFiles = new ArrayList<>();

    // Offline Local-Only Hotspot state (Android 8+)
    private volatile Object hotspotReservation = null;
    private volatile boolean hotspotActive = false;
    private volatile boolean hotspotStarting = false;
    private volatile String hotspotSsid = "";
    private volatile String hotspotPassword = "";
    private volatile String hotspotError = "";

    // Last connected peer (for Connect-first flow transition)
    private volatile String lastPeerId = "";
    private volatile String lastPeerName = "";
    private volatile String lastPeerCode = "";
    private volatile String lastPeerIp = "";
    private volatile String lastPeerUrl = "";
    private volatile long lastPeerAtMs = 0L;

    private final String deviceId;
    private volatile String deviceName;
    private final String deviceModel;
    private final String radarCode;

    private volatile boolean running = false;
    private volatile int port = 0;
    private ServerSocket serverSocket;
    private DatagramSocket discoverySocket;
    private WifiManager.MulticastLock multicastLock;
    private WifiManager.WifiLock wifiLock;
    private PowerManager.WakeLock wakeLock;
    private ExecutorService pool;
    private Thread acceptThread;
    private Thread beaconThread;
    private Thread listenThread;
    private Thread keepAliveThread;

    public PhoneKhatiShareServer(Context context) {
        this.context = context;
        this.deviceModel = cleanModelName();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String savedId = prefs.getString(KEY_DEVICE_ID, null);
        String savedCode = prefs.getString(KEY_RADAR_CODE, null);
        String savedName = prefs.getString(KEY_DEVICE_NAME, null);
        Random rng = new Random();
        if (savedId == null || savedId.trim().isEmpty()) {
            savedId = String.format(Locale.US, "%06x", rng.nextInt(0xFFFFFF));
            prefs.edit().putString(KEY_DEVICE_ID, savedId).apply();
        }
        if (savedCode == null || savedCode.trim().isEmpty()) {
            savedCode = String.format(Locale.US, "%04d", 1000 + rng.nextInt(9000));
            prefs.edit().putString(KEY_RADAR_CODE, savedCode).apply();
        }
        if (savedName == null || savedName.trim().isEmpty()) {
            savedName = this.deviceModel;
        }
        this.deviceId = savedId;
        this.radarCode = savedCode;
        this.deviceName = savedName;
    }

    private String cleanModelName() {
        String brand = Build.BRAND != null ? Build.BRAND.trim() : "";
        String model = Build.MODEL != null ? Build.MODEL.trim() : "Android";
        if (brand.isEmpty()) return model;
        String capBrand = brand.substring(0, 1).toUpperCase(Locale.US) + brand.substring(1);
        if (model.toLowerCase(Locale.US).startsWith(brand.toLowerCase(Locale.US))) {
            return model;
        }
        return capBrand + " " + model;
    }

    public void setDeviceName(String nextName) {
        if (nextName == null) return;
        String trimmed = nextName.trim();
        if (trimmed.isEmpty()) return;
        if (trimmed.length() > 28) trimmed = trimmed.substring(0, 28);
        this.deviceName = trimmed;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_DEVICE_NAME, trimmed).apply();
        } catch (Exception ignored) {}
    }

    private void toast(final String msg) {
        mainHandler.post(() -> Toast.makeText(context, msg, Toast.LENGTH_LONG).show());
    }

    public synchronized boolean start() {
        if (running) return true;
        ServerSocket ss = null;
        for (int p : HTTP_CANDIDATE_PORTS) {
            try {
                ServerSocket candidate = new ServerSocket();
                candidate.setReuseAddress(true);
                candidate.bind(new InetSocketAddress(p));
                ss = candidate;
                break;
            } catch (Exception ignored) {}
        }
        if (ss == null) return false;

        this.serverSocket = ss;
        this.port = ss.getLocalPort();
        this.running = true;
        this.pool = Executors.newCachedThreadPool();

        acquireLocks();
        startAcceptLoop();
        startRadarThreads();
        startKeepAliveThread();
        // Trigger one immediate active subnet sweep in case UDP broadcast is blocked on hotspot/router
        scanNearbyPeers();
        return true;
    }

    public synchronized void stop() {
        running = false;
        scanningRadar.set(false);
        pendingAutoSend = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (Exception ignored) {}
        serverSocket = null;
        port = 0;

        try {
            if (discoverySocket != null) discoverySocket.close();
        } catch (Exception ignored) {}
        discoverySocket = null;

        releaseLocks();
        peers.clear();

        if (pool != null) {
            pool.shutdownNow();
            pool = null;
        }
    }

    private void acquireLocks() {
        try {
            WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                if (multicastLock == null) {
                    multicastLock = wm.createMulticastLock("PhoneKhatiRadar");
                    multicastLock.setReferenceCounted(false);
                }
                if (!multicastLock.isHeld()) multicastLock.acquire();

                if (wifiLock == null) {
                    int mode = WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        mode = WifiManager.WIFI_MODE_FULL_LOW_LATENCY;
                    }
                    wifiLock = wm.createWifiLock(mode, "PhoneKhatiWifi");
                    wifiLock.setReferenceCounted(false);
                }
                if (!wifiLock.isHeld()) wifiLock.acquire();
            }
        } catch (Exception ignored) {}
        try {
            PowerManager pm = (PowerManager) context.getApplicationContext().getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (wakeLock == null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PhoneKhati:TransferWake");
                    wakeLock.setReferenceCounted(false);
                }
                if (!wakeLock.isHeld()) wakeLock.acquire(15 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
    }

    private void releaseLocks() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        } catch (Exception ignored) {}
        multicastLock = null;
        try {
            if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        } catch (Exception ignored) {}
        wifiLock = null;
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        wakeLock = null;
    }

    private void startKeepAliveThread() {
        keepAliveThread = new Thread(() -> {
            while (running) {
                try {
                    Thread.sleep(4000);
                    if (!running) break;
                    String url = lastPeerUrl;
                    String ip = lastPeerIp;
                    if (url != null && !url.isEmpty() && ip != null && !ip.isEmpty() && !directActive.get()) {
                        int p = 8787;
                        int lastColon = url.lastIndexOf(':');
                        if (lastColon > 6) {
                            try { p = Integer.parseInt(url.substring(lastColon + 1)); } catch (Exception ignored) {}
                        }
                        probePeer(ip, p, "direct");
                    }
                } catch (InterruptedException ignored) {
                    break;
                } catch (Exception ignored) {}
            }
        }, "pk-keepalive");
        keepAliveThread.setDaemon(true);
        keepAliveThread.start();
    }

    private void startAcceptLoop() {
        acceptThread = new Thread(() -> {
            while (running && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    final Socket client = serverSocket.accept();
                    if (pool != null && !pool.isShutdown()) {
                        pool.submit(() -> handleClient(client));
                    } else {
                        client.close();
                    }
                } catch (Exception ignored) {
                    if (!running) break;
                }
            }
        }, "pk-share-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    private void startRadarThreads() {
        // Listener on UDP 8788
        listenThread = new Thread(() -> {
            DatagramSocket ds = null;
            try {
                ds = new DatagramSocket(null);
                ds.setReuseAddress(true);
                ds.setBroadcast(true);
                ds.bind(new InetSocketAddress(DISCOVERY_PORT));
                discoverySocket = ds;
                byte[] buf = new byte[2048];
                while (running && !ds.isClosed()) {
                    try {
                        DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                        ds.receive(pkt);
                        String raw = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                        String senderIp = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : "";
                        handleBeaconPayload(raw, senderIp, "udp");
                    } catch (Exception ignored) {
                        if (!running) break;
                    }
                }
            } catch (Exception ignored) {
            } finally {
                try { if (ds != null) ds.close(); } catch (Exception ignored) {}
            }
        }, "pk-radar-listen");
        listenThread.setDaemon(true);
        listenThread.start();

        // Broadcaster sending JSON beacon every 1.8 seconds
        beaconThread = new Thread(() -> {
            DatagramSocket sender = null;
            try {
                sender = new DatagramSocket();
                sender.setBroadcast(true);
                while (running) {
                    try {
                        pruneStalePeers();
                        byte[] payload = buildIdentityJson().getBytes(StandardCharsets.UTF_8);
                        List<InetAddress> targets = getBroadcastAddresses();
                        for (InetAddress target : targets) {
                            try {
                                DatagramPacket pkt = new DatagramPacket(payload, payload.length, target, DISCOVERY_PORT);
                                sender.send(pkt);
                            } catch (Exception ignored) {}
                        }
                    } catch (Exception ignored) {}
                    try { Thread.sleep(1800); } catch (InterruptedException ignored) { break; }
                }
            } catch (Exception ignored) {
            } finally {
                try { if (sender != null) sender.close(); } catch (Exception ignored) {}
            }
        }, "pk-radar-beacon");
        beaconThread.setDaemon(true);
        beaconThread.start();
    }

    private List<InetAddress> getBroadcastAddresses() {
        List<InetAddress> out = new ArrayList<>();
        try {
            out.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception ignored) {}
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    InetAddress bcast = ia.getBroadcast();
                    if (bcast instanceof Inet4Address && !out.contains(bcast)) {
                        out.add(bcast);
                    }
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    private List<String> getLocalIpv4s() {
        List<String> priorityHotspot = new ArrayList<>();
        List<String> lan192 = new ArrayList<>();
        List<String> others = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                String ifaceName = nif.getName() != null ? nif.getName().toLowerCase(Locale.ROOT) : "";
                boolean isWifiOrAp = ifaceName.contains("wlan") || ifaceName.contains("swlan")
                    || ifaceName.contains("ap") || ifaceName.contains("p2p") || ifaceName.contains("softap");
                boolean isCell = ifaceName.startsWith("rmnet") || ifaceName.startsWith("ccmni")
                    || ifaceName.startsWith("clat") || ifaceName.startsWith("tun");
                if (isCell) continue;
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip == null || ip.startsWith("127.")) continue;
                        if (isWifiOrAp && ip.startsWith("192.168.")) {
                            priorityHotspot.add(0, ip);
                        } else if (ip.startsWith("192.168.")) {
                            lan192.add(ip);
                        } else if (isWifiOrAp) {
                            priorityHotspot.add(ip);
                        } else {
                            others.add(ip);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        List<String> out = new ArrayList<>();
        out.addAll(priorityHotspot);
        out.addAll(lan192);
        out.addAll(others);
        return out;
    }

    private String formatIpv4Int(int ip) {
        return (ip & 0xFF) + "." + ((ip >> 8) & 0xFF) + "." + ((ip >> 16) & 0xFF) + "." + ((ip >> 24) & 0xFF);
    }

    private List<String> getGatewayCandidates(Network network) {
        List<String> out = new ArrayList<>();
        try {
            LinkProperties lp = latestLinkProperties;
            if (lp == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && network != null) {
                ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) lp = cm.getLinkProperties(network);
            }
            if (lp != null) {
                for (RouteInfo ri : lp.getRoutes()) {
                    InetAddress gw = ri.getGateway();
                    if (gw instanceof Inet4Address) {
                        String s = gw.getHostAddress();
                        if (s != null && !s.equals("0.0.0.0") && !s.startsWith("127.") && !out.contains(s)) {
                            out.add(0, s);
                        }
                    }
                }
                for (android.net.LinkAddress la : lp.getLinkAddresses()) {
                    InetAddress a = la.getAddress();
                    if (a instanceof Inet4Address) {
                        String s = a.getHostAddress();
                        if (s != null) {
                            int dot = s.lastIndexOf('.');
                            if (dot > 0) {
                                String gwGuess = s.substring(0, dot + 1) + "1";
                                if (!gwGuess.equals(s) && !out.contains(gwGuess)) out.add(gwGuess);
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        try {
            WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                @SuppressWarnings("deprecation")
                DhcpInfo dhcp = wm.getDhcpInfo();
                if (dhcp != null && dhcp.gateway != 0) {
                    String gw = formatIpv4Int(dhcp.gateway);
                    if (!gw.equals("0.0.0.0") && !out.contains(gw)) out.add(gw);
                }
            }
        } catch (Exception ignored) {}
        for (String ip : getLocalIpv4s()) {
            int dot = ip.lastIndexOf('.');
            if (dot > 0) {
                String gwGuess = ip.substring(0, dot + 1) + "1";
                if (!gwGuess.equals(ip) && !out.contains(gwGuess)) out.add(gwGuess);
            }
        }
        for (String known : new String[]{"192.168.43.1", "192.168.49.1", "192.168.137.1", "192.168.225.1"}) {
            if (!out.contains(known)) out.add(known);
        }
        return out;
    }

    private HttpURLConnection openPeerConnection(String urlStr) throws Exception {
        URL url = new URL(urlStr);
        Network net = joinedHotspotNetwork;
        if (net != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                return (HttpURLConnection) net.openConnection(url);
            } catch (Exception ignored) {}
        }
        return (HttpURLConnection) url.openConnection();
    }

    private String guessMimeFromName(String name) {
        String lower = name != null ? name.toLowerCase(Locale.ROOT) : "";
        if (lower.endsWith(".apk")) return "application/vnd.android.package-archive";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".mkv")) return "video/x-matroska";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".zip")) return "application/zip";
        return "application/octet-stream";
    }

    private void handleBeaconPayload(String raw, String senderIp, String source) {
        if (raw == null || senderIp == null || senderIp.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject(raw);
            if (!"PhoneKhati".equals(obj.optString("app", ""))) return;
            String pid = obj.optString("deviceId", "");
            if (pid.isEmpty() || pid.equals(deviceId)) return;
            int pPort = obj.optInt("port", 8787);
            if (pPort <= 0) return;
            String pName = obj.optString("deviceName", "PhoneKhati Device");
            String pModel = obj.optString("model", "");
            String pCode = obj.optString("code", "0000");
            int sharedCount = obj.optInt("sharedCount", 0);

            long now = System.currentTimeMillis();
            PeerEntry existing = peers.get(pid);
            if (existing != null) {
                existing.deviceName = pName;
                existing.model = pModel;
                existing.code = pCode;
                existing.ip = senderIp;
                existing.port = pPort;
                existing.sharedCount = sharedCount;
                existing.lastSeenMs = now;
                existing.source = source;
            } else {
                peers.put(pid, new PeerEntry(pid, pName, pModel, pCode, senderIp, pPort, sharedCount, now, source));
            }
        } catch (Exception ignored) {}
    }

    private void pruneStalePeers() {
        long now = System.currentTimeMillis();
        for (Map.Entry<String, PeerEntry> entry : peers.entrySet()) {
            PeerEntry p = entry.getValue();
            // Keep HTTP/manual peers slightly longer (35s)
            long ttl = "udp".equals(p.source) ? PEER_TTL_MS : 35000L;
            if (now - p.lastSeenMs > ttl) {
                peers.remove(entry.getKey());
            }
        }
    }

    public void scanNearbyPeers() {
        if (!running) {
            start();
            return;
        }
        if (!scanningRadar.compareAndSet(false, true)) return;

        Thread t = new Thread(() -> {
            ExecutorService scanner = null;
            try {
                List<String> localIps = getLocalIpv4s();
                // Also fire an immediate burst of UDP beacons
                try (DatagramSocket burst = new DatagramSocket()) {
                    burst.setBroadcast(true);
                    byte[] payload = buildIdentityJson().getBytes(StandardCharsets.UTF_8);
                    for (InetAddress bcast : getBroadcastAddresses()) {
                        try {
                            burst.send(new DatagramPacket(payload, payload.length, bcast, DISCOVERY_PORT));
                        } catch (Exception ignored) {}
                    }
                } catch (Exception ignored) {}

                // First: hit exact Hotspot gateway IPs immediately (fastest path on Android hotspots)
                for (String gw : getGatewayCandidates(joinedHotspotNetwork)) {
                    if (localIps.contains(gw)) continue;
                    for (int p : PROBE_PORTS) {
                        if (!running) return;
                        if (probePeer(gw, p, "gateway")) break;
                    }
                }

                if (localIps.isEmpty()) return;
                scanner = Executors.newFixedThreadPool(24);
                // Scan up to 2 unique /24 subnets (covers hotspot + Wi-Fi cleanly)
                List<String> prefixes = new ArrayList<>();
                for (String ip : localIps) {
                    int lastDot = ip.lastIndexOf('.');
                    if (lastDot > 0) {
                        String pref = ip.substring(0, lastDot + 1);
                        if (!prefixes.contains(pref) && prefixes.size() < 2) {
                            prefixes.add(pref);
                        }
                    }
                }
                for (String prefix : prefixes) {
                    for (int host = 1; host <= 254; host++) {
                        final String candidateIp = prefix + host;
                        if (localIps.contains(candidateIp)) continue;
                        scanner.submit(() -> {
                            for (int p : PROBE_PORTS) {
                                if (!running) return;
                                if (probePeer(candidateIp, p, "radar")) return;
                            }
                        });
                    }
                }
                scanner.shutdown();
                scanner.awaitTermination(5, TimeUnit.SECONDS);
            } catch (Exception ignored) {
            } finally {
                if (scanner != null) scanner.shutdownNow();
                scanningRadar.set(false);
            }
        }, "pk-radar-sweep");
        t.setDaemon(true);
        t.start();
    }

    private boolean probePeer(String ip, int targetPort, String source) {
        HttpURLConnection conn = null;
        try {
            conn = openPeerConnection("http://" + ip + ":" + targetPort + "/pk-discover");
            conn.setConnectTimeout(450);
            conn.setReadTimeout(650);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Connection", "close");
            if (conn.getResponseCode() == 200) {
                String body = readStreamString(conn.getInputStream());
                if (body.contains("\"PhoneKhati\"")) {
                    handleBeaconPayload(body, ip, source);
                    return true;
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return false;
    }

    public String connectPeerByInput(String rawInput) {
        if (rawInput == null) return "{\"ok\":false,\"error\":\"IP খালি\"}";
        String cleaned = rawInput.trim()
            .replace("http://", "")
            .replace("https://", "");
        int slash = cleaned.indexOf('/');
        if (slash >= 0) cleaned = cleaned.substring(0, slash);

        String targetIp = cleaned;
        int targetPort = 8787;
        int colon = cleaned.indexOf(':');
        if (colon > 0) {
            targetIp = cleaned.substring(0, colon).trim();
            try {
                targetPort = Integer.parseInt(cleaned.substring(colon + 1).trim());
            } catch (Exception ignored) {
                targetPort = 8787;
            }
        }

        if (targetIp.isEmpty()) {
            return "{\"ok\":false,\"error\":\"সঠিক IP ঠিকানা দিন\"}";
        }
        boolean found = probePeer(targetIp, targetPort, "manual");
        if (!found && colon <= 0) {
            for (int p : PROBE_PORTS) {
                if (p == targetPort) continue;
                if (probePeer(targetIp, p, "manual")) {
                    targetPort = p;
                    found = true;
                    break;
                }
            }
        }

        try {
            JSONObject out = new JSONObject();
            out.put("ok", found);
            out.put("url", "http://" + targetIp + ":" + targetPort);
            if (!found) {
                out.put("error", "এই ঠিকানায় PhoneKhati শেয়ার চালু পাওয়া যায়নি");
            } else {
                notifyPeerHandshake("http://" + targetIp + ":" + targetPort);
            }
            return out.toString();
        } catch (Exception e) {
            return "{\"ok\":false}";
        }
    }

    private void notifyPeerHandshake(String peerUrl) {
        HttpURLConnection conn = null;
        try {
            List<String> urls = getLocalUrls();
            String myUrl = urls.isEmpty() ? "" : urls.get(0);
            String q = "/pk-connect?from=" + URLEncoder.encode(deviceName, "UTF-8")
                + "&code=" + URLEncoder.encode(radarCode, "UTF-8")
                + "&id=" + URLEncoder.encode(deviceId, "UTF-8")
                + "&port=" + port
                + "&url=" + URLEncoder.encode(myUrl, "UTF-8");
            conn = openPeerConnection(peerUrl + q);
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Length", "0");
            conn.setRequestProperty("Connection", "close");
            conn.setDoOutput(false);
            conn.getResponseCode();
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    public String fetchPeerFilesJson(String peerUrl) {
        if (peerUrl == null || peerUrl.trim().isEmpty()) return "{\"ok\":false,\"sharedFiles\":[]}";
        HttpURLConnection conn = null;
        try {
            String base = peerUrl.trim();
            if (base.endsWith("/")) base = base.substring(0, base.length() - 1);
            conn = openPeerConnection(base + "/files.json");
            conn.setConnectTimeout(3500);
            conn.setReadTimeout(5000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Connection", "close");
            if (conn.getResponseCode() == 200) {
                String body = readStreamString(conn.getInputStream());
                JSONObject parsed = new JSONObject(body);
                parsed.put("ok", true);
                return parsed.toString();
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return "{\"ok\":false,\"sharedFiles\":[]}";
    }

    public boolean sendSharedFilesToPeer(final String peerUrl) {
        if (peerUrl == null || peerUrl.trim().isEmpty()) return false;
        final List<SharedEntry> queue = new ArrayList<>(sharedFiles);
        if (queue.isEmpty()) {
            toast("আগে পাঠানোর ফাইল যোগ করুন");
            return false;
        }
        if (!directActive.compareAndSet(false, true)) {
            toast("আরেকটি ট্রান্সফার চলছে, একটু অপেক্ষা করুন");
            return false;
        }

        final String base = peerUrl.trim().endsWith("/")
            ? peerUrl.trim().substring(0, peerUrl.trim().length() - 1)
            : peerUrl.trim();

        directDirection = "send";
        directTotalFiles = queue.size();
        directDoneFiles = 0;
        directProgressPct = 0;
        directError = "";
        directLabel = "সংযোগ স্থাপন করা হচ্ছে...";

        Thread t = new Thread(() -> {
            activeTransfers.incrementAndGet();
            List<SharedEntry> sentEntries = new ArrayList<>();
            try {
                notifyPeerHandshake(base);
                for (int i = 0; i < queue.size(); i++) {
                    SharedEntry entry = queue.get(i);
                    directLabel = entry.name;
                    directProgressPct = 0;
                    Exception lastErr = null;
                    boolean sentOk = false;
                    for (int attempt = 1; attempt <= 3; attempt++) {
                        try {
                            streamSingleFileToPeer(base, entry);
                            sentOk = true;
                            break;
                        } catch (Exception ex) {
                            lastErr = ex;
                            if (attempt < 3) {
                                directLabel = entry.name + " (আবার চেষ্টা " + (attempt + 1) + "/3)";
                                try { Thread.sleep(800); } catch (InterruptedException ignored) { break; }
                            }
                        }
                    }
                    if (!sentOk) {
                        throw (lastErr != null ? lastErr : new Exception("ফাইল পাঠানো যায়নি"));
                    }
                    sentEntries.add(entry);
                    sharedFiles.remove(entry);
                    directDoneFiles = i + 1;
                    directProgressPct = 100;
                }
                if (!sentEntries.isEmpty()) {
                    String sentStamp = new SimpleDateFormat("hh:mm a", Locale.US).format(new Date());
                    List<ReceivedEntry> completed = new ArrayList<>();
                    for (SharedEntry sent : sentEntries) {
                        completed.add(new ReceivedEntry(sent.name, sent.sizeBytes, sentStamp));
                    }
                    recordCompletedSendBatch(completed);
                }
                toast("সফলভাবে " + queue.size() + "টি ফাইল পাঠানো হয়েছে!");
            } catch (Exception e) {
                String detail = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                directError = "পাঠাতে সমস্যা: " + detail;
                toast(directError);
            } finally {
                activeTransfers.decrementAndGet();
                directActive.set(false);
            }
        }, "pk-direct-send");
        t.setDaemon(true);
        t.start();
        return true;
    }

    private void recordCompletedSendBatch(List<ReceivedEntry> entries) {
        synchronized (completedLock) {
            lastCompletedFiles.clear();
            int limit = Math.min(50, entries.size());
            for (int i = 0; i < limit; i++) {
                lastCompletedFiles.add(entries.get(i));
            }
            lastCompletedDirection = "send";
            lastCompletedAtMs = System.currentTimeMillis();
            lastCompletedBatchId++;
        }
    }

    private void recordCompletedReceivedFile(ReceivedEntry entry) {
        synchronized (completedLock) {
            long now = System.currentTimeMillis();
            boolean sameBatch = "receive".equals(lastCompletedDirection) && (now - lastCompletedAtMs) < 12000L;
            if (!sameBatch) {
                lastCompletedFiles.clear();
            }
            if (lastCompletedFiles.size() < 50) {
                lastCompletedFiles.add(0, entry);
            }
            lastCompletedDirection = "receive";
            lastCompletedAtMs = now;
            lastCompletedBatchId++;
        }
    }

    private InputStream openEntryInputStream(SharedEntry entry) throws Exception {
        if (entry.file != null) {
            return new FileInputStream(entry.file);
        }
        if (entry.uri != null) {
            return context.getContentResolver().openInputStream(entry.uri);
        }
        return null;
    }

    private void streamSingleFileToPeer(String baseUrl, SharedEntry entry) throws Exception {
        InputStream fis = null;
        HttpURLConnection conn = null;
        OutputStream os = null;
        try {
            fis = openEntryInputStream(entry);
            if (fis == null) throw new Exception("ফাইল পড়া যায়নি");
            String endpoint = baseUrl + "/upload?name=" + URLEncoder.encode(entry.name, "UTF-8")
                + "&from=" + URLEncoder.encode(deviceName, "UTF-8");
            conn = openPeerConnection(endpoint);
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(120000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setUseCaches(false);
            conn.setRequestProperty("Connection", "close");
            conn.setRequestProperty("Content-Type", entry.mime != null && !entry.mime.isEmpty() ? entry.mime : "application/octet-stream");

            // Use fixed length ONLY for local File (exact known length); use chunked streaming for content:// URIs
            // so stale/inaccurate OpenableColumns.SIZE never throws ProtocolException.
            long size = -1;
            if (entry.file != null && entry.file.exists() && entry.file.length() > 0) {
                size = entry.file.length();
                conn.setFixedLengthStreamingMode(size);
            } else {
                size = entry.sizeBytes > 0 ? entry.sizeBytes : -1;
                conn.setChunkedStreamingMode(65536);
            }

            os = new BufferedOutputStream(conn.getOutputStream(), 65536);
            byte[] buf = new byte[65536];
            int n;
            long sent = 0;
            while ((n = fis.read(buf)) != -1) {
                os.write(buf, 0, n);
                sent += n;
                bytesSent.addAndGet(n);
                if (size > 0) {
                    directProgressPct = (int) Math.min(99, (sent * 100L) / size);
                }
            }
            os.flush();
            os.close();
            os = null;

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new Exception("রিসিভার সাড়া দেয়নি (HTTP " + code + ")");
            }
        } finally {
            try { if (os != null) os.close(); } catch (Exception ignored) {}
            try { if (fis != null) fis.close(); } catch (Exception ignored) {}
            if (conn != null) conn.disconnect();
        }
    }

    public boolean pullFileFromPeer(final String peerUrl, final int fileId, final String fileName) {
        if (peerUrl == null || peerUrl.trim().isEmpty()) return false;
        if (!directActive.compareAndSet(false, true)) {
            toast("আরেকটি ট্রান্সফার চলছে, একটু অপেক্ষা করুন");
            return false;
        }
        final String base = peerUrl.trim().endsWith("/")
            ? peerUrl.trim().substring(0, peerUrl.trim().length() - 1)
            : peerUrl.trim();
        final String safeName = (fileName != null && !fileName.trim().isEmpty())
            ? fileName.replaceAll("[/\\\\:*?\"<>|]", "_").trim()
            : ("PhoneKhati_" + System.currentTimeMillis());

        directDirection = "receive";
        directTotalFiles = 1;
        directDoneFiles = 0;
        directProgressPct = 0;
        directError = "";
        directLabel = safeName;

        Thread t = new Thread(() -> {
            activeTransfers.incrementAndGet();
            HttpURLConnection conn = null;
            InputStream in = null;
            OutputStream dest = null;
            ContentValues pendingValues = null;
            Uri insertedUri = null;
            ContentResolver resolver = context.getContentResolver();
            try {
                conn = openPeerConnection(base + "/download/" + fileId);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(120000);
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Connection", "close");
                if (conn.getResponseCode() != 200) throw new Exception("HTTP " + conn.getResponseCode());

                long expected = -1;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    expected = conn.getContentLengthLong();
                } else {
                    expected = conn.getContentLength();
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    pendingValues = new ContentValues();
                    pendingValues.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    pendingValues.put(MediaStore.Downloads.MIME_TYPE, guessMimeFromName(safeName));
                    pendingValues.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/PhoneKhati");
                    pendingValues.put(MediaStore.Downloads.IS_PENDING, 1);
                    insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, pendingValues);
                    if (insertedUri != null) dest = resolver.openOutputStream(insertedUri);
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "PhoneKhati");
                    if (!dir.exists()) dir.mkdirs();
                    dest = new FileOutputStream(new File(dir, safeName));
                }
                if (dest == null) throw new Exception("Cannot create file");

                in = new BufferedInputStream(conn.getInputStream(), 65536);
                byte[] buf = new byte[65536];
                int n;
                long total = 0;
                while ((n = in.read(buf)) != -1) {
                    dest.write(buf, 0, n);
                    total += n;
                    bytesReceived.addAndGet(n);
                    if (expected > 0) {
                        directProgressPct = (int) Math.min(99, (total * 100L) / expected);
                    }
                }
                dest.flush();
                dest.close();
                dest = null;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && insertedUri != null && pendingValues != null) {
                    pendingValues.clear();
                    pendingValues.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(insertedUri, pendingValues, null, null);
                }
                String stamp = new SimpleDateFormat("hh:mm a", Locale.US).format(new Date());
                ReceivedEntry rec = new ReceivedEntry(safeName, total, stamp);
                receivedFiles.add(0, rec);
                recordCompletedReceivedFile(rec);
                directDoneFiles = 1;
                directProgressPct = 100;
                toast("ফাইল সেভ হয়েছে: Downloads/PhoneKhati/" + safeName);
            } catch (Exception e) {
                directError = "ফাইল নামাতে সমস্যা হয়েছে";
                toast(directError);
            } finally {
                try { if (dest != null) dest.close(); } catch (Exception ignored) {}
                try { if (in != null) in.close(); } catch (Exception ignored) {}
                if (conn != null) conn.disconnect();
                activeTransfers.decrementAndGet();
                directActive.set(false);
            }
        }, "pk-direct-pull");
        t.setDaemon(true);
        t.start();
        return true;
    }

    private long resolveUriSize(Uri uri) {
        AssetFileDescriptor afd = null;
        try {
            afd = context.getContentResolver().openAssetFileDescriptor(uri, "r");
            if (afd != null && afd.getLength() >= 0) return afd.getLength();
        } catch (Exception ignored) {
        } finally {
            try { if (afd != null) afd.close(); } catch (Exception ignored) {}
        }
        return -1;
    }

    public void addSharedUri(Uri uri) {
        if (uri == null) return;
        try {
            ContentResolver cr = context.getContentResolver();
            String name = "file_" + idGen.get();
            long size = -1;
            Cursor cursor = null;
            try {
                cursor = cr.query(uri, null, null, null, null);
                if (cursor != null && cursor.moveToFirst()) {
                    int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (nameIdx >= 0) {
                        String n = cursor.getString(nameIdx);
                        if (n != null && !n.trim().isEmpty()) name = n.trim();
                    }
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        size = cursor.getLong(sizeIdx);
                    }
                }
            } finally {
                if (cursor != null) cursor.close();
            }
            if (size < 0) size = resolveUriSize(uri);
            String mime = cr.getType(uri);
            if (mime == null || mime.isEmpty()) mime = "application/octet-stream";

            for (SharedEntry e : sharedFiles) {
                if (e.uri != null && e.uri.equals(uri)) return;
            }
            sharedFiles.add(new SharedEntry(idGen.getAndIncrement(), uri, name, size, mime));
        } catch (Exception ignored) {}
    }

    public boolean addInstalledAppApk(String packageName) {
        if (packageName == null || packageName.trim().isEmpty()) return false;
        String pkg = packageName.trim();
        for (SharedEntry e : sharedFiles) {
            if (pkg.equals(e.packageName)) return true;
        }
        try {
            PackageManager pm = context.getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            if (ai == null || ai.publicSourceDir == null) return false;
            File apk = new File(ai.publicSourceDir);
            if (!apk.exists() || !apk.canRead()) return false;

            CharSequence labelCs = pm.getApplicationLabel(ai);
            String label = labelCs != null ? labelCs.toString().trim() : pkg;
            String ver = "";
            try {
                PackageInfo pi = pm.getPackageInfo(pkg, 0);
                if (pi != null && pi.versionName != null) ver = pi.versionName.trim();
            } catch (Exception ignored) {}

            String safeLabel = label.replaceAll("[/\\\\:*?\"<>|\\s]+", "_").replaceAll("_+", "_");
            if (safeLabel.isEmpty()) safeLabel = pkg;
            String fileName = ver.isEmpty() ? (safeLabel + ".apk") : (safeLabel + "_v" + ver + ".apk");

            sharedFiles.add(new SharedEntry(
                idGen.getAndIncrement(),
                null,
                apk,
                fileName,
                apk.length(),
                "application/vnd.android.package-archive",
                "app",
                pkg
            ));
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private String renderIconDataUrl(Drawable drawable) {
        if (drawable == null) return "";
        try {
            int size = 72;
            Bitmap bitmap;
            if (drawable instanceof BitmapDrawable && ((BitmapDrawable) drawable).getBitmap() != null) {
                Bitmap src = ((BitmapDrawable) drawable).getBitmap();
                bitmap = Bitmap.createScaledBitmap(src, size, size, true);
            } else {
                bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bitmap);
                drawable.setBounds(0, 0, size, size);
                drawable.draw(canvas);
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 90, baos);
            byte[] bytes = baos.toByteArray();
            return "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP);
        } catch (Exception ignored) {
            return "";
        }
    }

    public String getAppIconDataUrl(String packageName) {
        if (packageName == null || packageName.trim().isEmpty()) return "";
        try {
            PackageManager pm = context.getPackageManager();
            Drawable d = pm.getApplicationIcon(packageName.trim());
            return renderIconDataUrl(d);
        } catch (Exception ignored) {
            return "";
        }
    }

    public String listInstalledAppsJson() {
        try {
            PackageManager pm = context.getPackageManager();
            String selfPkg = context.getPackageName();
            Set<String> seen = new HashSet<>();
            List<JSONObject> items = new ArrayList<>();

            // Always try to include PhoneKhati itself first
            try {
                ApplicationInfo selfInfo = pm.getApplicationInfo(selfPkg, 0);
                if (selfInfo != null && selfInfo.publicSourceDir != null) {
                    File apk = new File(selfInfo.publicSourceDir);
                    if (apk.exists()) {
                        PackageInfo pi = pm.getPackageInfo(selfPkg, 0);
                        JSONObject o = new JSONObject();
                        o.put("packageName", selfPkg);
                        o.put("appName", "ফোন খাঁটি");
                        o.put("versionName", pi != null && pi.versionName != null ? pi.versionName : "1.0");
                        o.put("sizeBytes", apk.length());
                        o.put("isSelf", true);
                        o.put("isSystem", false);
                        o.put("icon", renderIconDataUrl(pm.getApplicationIcon(selfInfo)));
                        items.add(o);
                        seen.add(selfPkg);
                    }
                }
            } catch (Exception ignored) {}

            // Query launcher apps (works cleanly on Android 11–15 with <queries> MAIN/LAUNCHER)
            Intent launcherIntent = new Intent(Intent.ACTION_MAIN, null);
            launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> resolved = pm.queryIntentActivities(launcherIntent, 0);
            List<JSONObject> others = new ArrayList<>();
            if (resolved != null) {
                for (ResolveInfo ri : resolved) {
                    if (ri == null || ri.activityInfo == null) continue;
                    String pkg = ri.activityInfo.packageName;
                    if (pkg == null || seen.contains(pkg)) continue;
                    seen.add(pkg);
                    try {
                        ApplicationInfo ai = ri.activityInfo.applicationInfo;
                        if (ai == null || ai.publicSourceDir == null) continue;
                        File apk = new File(ai.publicSourceDir);
                        if (!apk.exists() || apk.length() <= 0) continue;
                        CharSequence labelCs = ri.loadLabel(pm);
                        String appName = labelCs != null ? labelCs.toString().trim() : pkg;
                        String ver = "";
                        try {
                            PackageInfo pi = pm.getPackageInfo(pkg, 0);
                            if (pi != null && pi.versionName != null) ver = pi.versionName;
                        } catch (Exception ignored) {}
                        boolean isSys = (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                        JSONObject o = new JSONObject();
                        o.put("packageName", pkg);
                        o.put("appName", appName);
                        o.put("versionName", ver);
                        o.put("sizeBytes", apk.length());
                        o.put("isSelf", false);
                        o.put("isSystem", isSys);
                        if (!isSys || others.size() < 40) {
                            o.put("icon", renderIconDataUrl(ri.loadIcon(pm)));
                        } else {
                            o.put("icon", "");
                        }
                        others.add(o);
                    } catch (Exception ignored) {}
                }
            }

            Collections.sort(others, (a, b) -> {
                boolean sa = a.optBoolean("isSystem", false);
                boolean sb = b.optBoolean("isSystem", false);
                if (sa != sb) return sa ? 1 : -1;
                return a.optString("appName", "").compareToIgnoreCase(b.optString("appName", ""));
            });

            JSONArray arr = new JSONArray();
            for (JSONObject o : items) arr.put(o);
            for (JSONObject o : others) arr.put(o);
            return arr.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    public boolean startLocalHotspot() {
        if (hotspotActive) {
            start();
            return true;
        }
        if (hotspotStarting) return true;
        hotspotError = "";
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            hotspotError = "এই Android ভার্সনে ফোনের সেটিংস থেকে হটস্পট চালু করুন";
            return false;
        }
        final WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm == null) {
            hotspotError = "Wi-Fi হটস্পট সার্ভিস পাওয়া যায়নি";
            return false;
        }
        hotspotStarting = true;
        mainHandler.post(() -> {
            try {
                wm.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                    @Override
                    public void onStarted(WifiManager.LocalOnlyHotspotReservation reservation) {
                        super.onStarted(reservation);
                        hotspotReservation = reservation;
                        hotspotStarting = false;
                        hotspotActive = true;
                        hotspotError = "";
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                SoftApConfiguration cfg = reservation.getSoftApConfiguration();
                                if (cfg != null) {
                                    hotspotSsid = stripQuotes(cfg.getSsid());
                                    hotspotPassword = stripQuotes(cfg.getPassphrase());
                                }
                            } else {
                                @SuppressWarnings("deprecation")
                                WifiConfiguration cfg = reservation.getWifiConfiguration();
                                if (cfg != null) {
                                    hotspotSsid = stripQuotes(cfg.SSID);
                                    hotspotPassword = stripQuotes(cfg.preSharedKey);
                                }
                            }
                        } catch (Exception ignored) {}
                        start();
                        toast("হটস্পট চালু — প্রেরক QR স্ক্যান করলেই ফাইল আসবে");
                        mainHandler.postDelayed(() -> scanNearbyPeers(), 800);
                    }

                    @Override
                    public void onStopped() {
                        super.onStopped();
                        hotspotActive = false;
                        hotspotStarting = false;
                        hotspotReservation = null;
                    }

                    @Override
                    public void onFailed(int reason) {
                        super.onFailed(reason);
                        hotspotActive = false;
                        hotspotStarting = false;
                        hotspotReservation = null;
                        if (reason == WifiManager.LocalOnlyHotspotCallback.ERROR_TETHERING_DISALLOWED) {
                            hotspotError = "হটস্পট অনুমতি বা সিস্টেম সেটিংস থেকে চালু করুন";
                        } else if (reason == WifiManager.LocalOnlyHotspotCallback.ERROR_INCOMPATIBLE_MODE) {
                            hotspotError = "আগে থেকে হটস্পট চালু আছে অথবা Wi-Fi মোড পরিবর্তন করুন";
                        } else {
                            hotspotError = "অটো-হটস্পট চালু হয়নি — ফোনের হটস্পট চালু করুন";
                        }
                        toast(hotspotError);
                    }
                }, mainHandler);
            } catch (SecurityException se) {
                hotspotStarting = false;
                hotspotActive = false;
                hotspotError = "হটস্পট চালুর জন্য Nearby / Location অনুমতি দিন";
                toast(hotspotError);
            } catch (Exception e) {
                hotspotStarting = false;
                hotspotActive = false;
                hotspotError = "অটো-হটস্পট চালু করা যায়নি — ফোনের হটস্পট চালু করুন";
                toast(hotspotError);
            }
        });
        return true;
    }

    public void stopLocalHotspot() {
        hotspotStarting = false;
        hotspotActive = false;
        hotspotSsid = "";
        hotspotPassword = "";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && hotspotReservation instanceof WifiManager.LocalOnlyHotspotReservation) {
                ((WifiManager.LocalOnlyHotspotReservation) hotspotReservation).close();
            }
        } catch (Exception ignored) {}
        hotspotReservation = null;
    }

    private String stripQuotes(String value) {
        if (value == null) return "";
        String s = value.trim();
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) {
            s = s.substring(1, s.length() - 1);
        }
        return s;
    }

    private volatile ConnectivityManager.NetworkCallback hotspotJoinCallback = null;
    private volatile Network joinedHotspotNetwork = null;
    private volatile LinkProperties latestLinkProperties = null;
    private volatile boolean joiningHotspot = false;
    private volatile boolean pendingAutoSend = false;
    private volatile boolean handshakeInProgress = false;
    private volatile String joinStatus = "";

    private void discoverAndHandshakeGateway(final Network network, final String ssidLabel) {
        if (handshakeInProgress) return;
        handshakeInProgress = true;
        Thread t = new Thread(() -> {
            try {
                for (int attempt = 0; attempt < 15; attempt++) {
                    if (joinedHotspotNetwork == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && attempt > 0) {
                        return;
                    }
                    List<String> gateways = getGatewayCandidates(network);
                    int totalTasks = Math.max(1, gateways.size() * PROBE_PORTS.length);
                    final AtomicReference<String> matchedIp = new AtomicReference<>(null);
                    final AtomicInteger matchedPort = new AtomicInteger(0);
                    ExecutorService gwPool = Executors.newFixedThreadPool(Math.min(32, totalTasks));
                    for (final String gw : gateways) {
                        for (final int p : PROBE_PORTS) {
                            gwPool.submit(() -> {
                                if (matchedIp.get() != null) return;
                                if (probePeer(gw, p, "hotspot")) {
                                    if (matchedIp.compareAndSet(null, gw)) {
                                        matchedPort.set(p);
                                    }
                                }
                            });
                        }
                    }
                    gwPool.shutdown();
                    try { gwPool.awaitTermination(1400, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
                    gwPool.shutdownNow();

                    String foundIp = matchedIp.get();
                    int foundPort = matchedPort.get();
                    if (foundIp != null && foundPort > 0) {
                        String foundUrl = "http://" + foundIp + ":" + foundPort;
                        PeerEntry match = null;
                        for (PeerEntry pe : peers.values()) {
                            if (foundIp.equals(pe.ip) && pe.port == foundPort) {
                                match = pe;
                                break;
                            }
                        }
                        if (match != null) {
                            lastPeerId = match.deviceId;
                            lastPeerName = match.deviceName;
                            lastPeerCode = match.code;
                            lastPeerIp = match.ip;
                            lastPeerUrl = match.getUrl();
                            lastPeerAtMs = System.currentTimeMillis();
                        } else {
                            lastPeerId = foundUrl;
                            lastPeerName = ssidLabel;
                            lastPeerCode = "----";
                            lastPeerIp = foundIp;
                            lastPeerUrl = foundUrl;
                            lastPeerAtMs = System.currentTimeMillis();
                        }
                        notifyPeerHandshake(foundUrl);
                        joiningHotspot = false;
                        joinStatus = "যুক্ত হয়েছে: " + (match != null ? match.deviceName : ssidLabel);
                        boolean shouldSend = pendingAutoSend && !sharedFiles.isEmpty();
                        pendingAutoSend = false;
                        if (shouldSend) {
                            toast("যুক্ত হয়েছে — ফাইল পাঠানো শুরু হচ্ছে...");
                            sendSharedFilesToPeer(foundUrl);
                        } else {
                            toast("যুক্ত হয়েছে! এখন ফাইল পাঠাতে পারেন");
                        }
                        return;
                    }
                    try { Thread.sleep(600); } catch (InterruptedException ignored) { return; }
                }
                scanNearbyPeers();
                joinStatus = "রিসিভার ফোনে সাড়া পাওয়া যায়নি — রিসিভারে PhoneKhati খোলা রাখুন";
            } finally {
                handshakeInProgress = false;
            }
        }, "pk-gw-handshake");
        t.setDaemon(true);
        t.start();
    }

    public boolean connectToHotspotWifi(final String ssid, final String password) {
        return connectToHotspotWifiAndSend(ssid, password, false);
    }

    public boolean connectToHotspotWifiAndSend(final String ssid, final String password, final boolean autoSend) {
        if (ssid == null || ssid.trim().isEmpty()) return false;
        final String cleanSsid = stripQuotes(ssid);
        final String cleanPass = stripQuotes(password);
        disconnectJoinedHotspot();
        pendingAutoSend = autoSend;
        joiningHotspot = true;
        joinStatus = "রিসিভারের হটস্পটে যুক্ত হচ্ছে: " + cleanSsid;
        toast(joinStatus);

        mainHandler.post(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                    if (cm == null) {
                        joiningHotspot = false;
                        pendingAutoSend = false;
                        joinStatus = "সংযোগ করা যায়নি";
                        return;
                    }
                    WifiManager wmCheck = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                    if (wmCheck != null && !wmCheck.isWifiEnabled()) {
                        joiningHotspot = false;
                        pendingAutoSend = false;
                        joinStatus = "Wi-Fi সুইচ বন্ধ আছে — চালু করে আবার স্ক্যান করুন";
                        toast(joinStatus);
                        return;
                    }
                    WifiNetworkSpecifier.Builder specBuilder = new WifiNetworkSpecifier.Builder().setSsid(cleanSsid);
                    if (!cleanPass.isEmpty()) {
                        specBuilder.setWpa2Passphrase(cleanPass);
                    }
                    NetworkRequest req = new NetworkRequest.Builder()
                        .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                        .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                        .setNetworkSpecifier(specBuilder.build())
                        .build();

                    ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
                        @Override
                        public void onAvailable(Network network) {
                            super.onAvailable(network);
                            joinedHotspotNetwork = network;
                            try {
                                cm.bindProcessToNetwork(network);
                                latestLinkProperties = cm.getLinkProperties(network);
                            } catch (Exception ignored) {}
                            joiningHotspot = false;
                            joinStatus = "হটস্পটে যুক্ত — রিসিভারের সাথে সংযোগ হচ্ছে...";
                            start();
                            discoverAndHandshakeGateway(network, cleanSsid);
                        }

                        @Override
                        public void onLinkPropertiesChanged(Network network, LinkProperties linkProperties) {
                            super.onLinkPropertiesChanged(network, linkProperties);
                            if (joinedHotspotNetwork != null && joinedHotspotNetwork.equals(network)) {
                                latestLinkProperties = linkProperties;
                                if (lastPeerUrl.isEmpty()) {
                                    discoverAndHandshakeGateway(network, cleanSsid);
                                }
                            }
                        }

                        @Override
                        public void onUnavailable() {
                            super.onUnavailable();
                            joinedHotspotNetwork = null;
                            latestLinkProperties = null;
                            joiningHotspot = false;
                            pendingAutoSend = false;
                            joinStatus = "হটস্পটে যুক্ত হওয়া যায়নি — পপআপে Connect দিন ও পুরোনো Wi-Fi ডিসকানেক্ট করে চেষ্টা করুন";
                            toast(joinStatus);
                        }

                        @Override
                        public void onLost(Network network) {
                            super.onLost(network);
                            if (joinedHotspotNetwork != null && joinedHotspotNetwork.equals(network)) {
                                joinedHotspotNetwork = null;
                                latestLinkProperties = null;
                            }
                            try {
                                cm.bindProcessToNetwork(null);
                            } catch (Exception ignored) {}
                            if (!directActive.get()) {
                                joinStatus = "সংযোগ বিচ্ছিন্ন হয়েছে — আবার QR স্ক্যান করুন";
                            }
                        }
                    };
                    hotspotJoinCallback = cb;
                    cm.requestNetwork(req, cb);
                } else {
                    WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                    if (wm == null) {
                        joiningHotspot = false;
                        joinStatus = "সংযোগ করা যায়নি";
                        return;
                    }
                    if (!wm.isWifiEnabled()) {
                        @SuppressWarnings("deprecation")
                        boolean enabled = wm.setWifiEnabled(true);
                        if (!enabled) {
                            joiningHotspot = false;
                            joinStatus = "Wi-Fi চালু করা যায়নি";
                            return;
                        }
                    }
                    @SuppressWarnings("deprecation")
                    WifiConfiguration wc = new WifiConfiguration();
                    wc.SSID = "\"" + cleanSsid + "\"";
                    if (!cleanPass.isEmpty()) {
                        wc.preSharedKey = "\"" + cleanPass + "\"";
                    } else {
                        wc.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE);
                    }
                    @SuppressWarnings("deprecation")
                    int netId = wm.addNetwork(wc);
                    if (netId >= 0) {
                        @SuppressWarnings("deprecation")
                        boolean ok = wm.enableNetwork(netId, true);
                        joiningHotspot = false;
                        joinStatus = ok ? ("হটস্পটে যুক্ত — রিসিভার খোঁজা হচ্ছে...") : "হটস্পটে যুক্ত হওয়া যায়নি";
                        if (ok) {
                            start();
                            mainHandler.postDelayed(() -> discoverAndHandshakeGateway(null, cleanSsid), 1400);
                        }
                    } else {
                        joiningHotspot = false;
                        joinStatus = "হটস্পট কনফিগার করা যায়নি";
                    }
                }
            } catch (Exception e) {
                joiningHotspot = false;
                pendingAutoSend = false;
                joinStatus = "হটস্পটে যুক্ত হতে সমস্যা: " + (e.getMessage() != null ? e.getMessage() : "অজানা");
                toast(joinStatus);
            }
        });
        return true;
    }

    public void disconnectJoinedHotspot() {
        joiningHotspot = false;
        pendingAutoSend = false;
        handshakeInProgress = false;
        joinStatus = "";
        joinedHotspotNetwork = null;
        latestLinkProperties = null;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    try { cm.bindProcessToNetwork(null); } catch (Exception ignored) {}
                    if (hotspotJoinCallback != null) {
                        try { cm.unregisterNetworkCallback(hotspotJoinCallback); } catch (Exception ignored) {}
                    }
                }
            }
        } catch (Exception ignored) {}
        hotspotJoinCallback = null;
    }

    private String escapeWifiQr(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace(":", "\\:");
    }

    public void removeSharedFile(int id) {
        for (SharedEntry e : sharedFiles) {
            if (e.id == id) {
                sharedFiles.remove(e);
                return;
            }
        }
    }

    public void removeSharedByPackage(String packageName) {
        if (packageName == null || packageName.isEmpty()) return;
        for (SharedEntry e : sharedFiles) {
            if (packageName.equals(e.packageName)) {
                sharedFiles.remove(e);
            }
        }
    }

    public void clearSharedFiles() {
        sharedFiles.clear();
    }

    private List<String> getLocalUrls() {
        List<String> urls = new ArrayList<>();
        if (port <= 0) return urls;
        for (String ip : getLocalIpv4s()) {
            urls.add("http://" + ip + ":" + port);
        }
        return urls;
    }

    private String buildIdentityJson() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("app", "PhoneKhati");
            obj.put("protocol", 2);
            obj.put("deviceId", deviceId);
            obj.put("deviceName", deviceName);
            obj.put("model", deviceModel);
            obj.put("code", radarCode);
            obj.put("port", port);
            obj.put("sharedCount", sharedFiles.size());
            return obj.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    public String getStatusJson() {
        pruneStalePeers();
        try {
            JSONObject out = new JSONObject();
            List<String> urls = getLocalUrls();
            JSONArray urlArr = new JSONArray();
            for (String u : urls) urlArr.put(u);

            JSONArray sArr = new JSONArray();
            for (SharedEntry e : sharedFiles) {
                JSONObject o = new JSONObject();
                o.put("id", e.id);
                o.put("name", e.name);
                o.put("sizeBytes", e.sizeBytes);
                o.put("mime", e.mime);
                o.put("kind", e.kind);
                o.put("packageName", e.packageName);
                sArr.put(o);
            }

            JSONArray rArr = new JSONArray();
            for (ReceivedEntry r : receivedFiles) {
                JSONObject o = new JSONObject();
                o.put("name", r.name);
                o.put("sizeBytes", r.sizeBytes);
                o.put("savedAt", r.savedAt);
                rArr.put(o);
            }

            JSONArray pArr = new JSONArray();
            for (PeerEntry p : peers.values()) {
                JSONObject o = new JSONObject();
                o.put("deviceId", p.deviceId);
                o.put("deviceName", p.deviceName);
                o.put("model", p.model);
                o.put("code", p.code);
                o.put("ip", p.ip);
                o.put("port", p.port);
                o.put("url", p.getUrl());
                o.put("sharedCount", p.sharedCount);
                o.put("lastSeenMs", p.lastSeenMs);
                o.put("source", p.source);
                pArr.put(o);
            }

            JSONObject transfer = new JSONObject();
            transfer.put("active", directActive.get());
            transfer.put("direction", directDirection);
            transfer.put("label", directLabel);
            transfer.put("doneFiles", directDoneFiles);
            transfer.put("totalFiles", directTotalFiles);
            transfer.put("progressPct", directProgressPct);
            transfer.put("error", directError);

            JSONObject hotspot = new JSONObject();
            hotspot.put("active", hotspotActive);
            hotspot.put("starting", hotspotStarting);
            hotspot.put("ssid", hotspotSsid);
            hotspot.put("password", hotspotPassword);
            hotspot.put("error", hotspotError);
            hotspot.put("joining", joiningHotspot);
            hotspot.put("joinStatus", joinStatus);
            String wifiQr = (!hotspotSsid.isEmpty())
                ? ("WIFI:T:WPA;S:" + escapeWifiQr(hotspotSsid) + ";P:" + escapeWifiQr(hotspotPassword) + ";;")
                : "";
            hotspot.put("wifiQr", wifiQr);

            out.put("running", running);
            out.put("port", port);
            out.put("primaryUrl", urls.isEmpty() ? "" : urls.get(0));
            out.put("urls", urlArr);
            out.put("deviceId", deviceId);
            out.put("deviceName", deviceName);
            out.put("model", deviceModel);
            out.put("radarCode", radarCode);
            out.put("scanningRadar", scanningRadar.get());
            out.put("peers", pArr);
            out.put("transfer", transfer);
            JSONObject radio = new JSONObject();
            boolean wifiOn = false;
            boolean mobileOn = false;
            boolean routerWifiOn = false;
            boolean locOn = true;
            try {
                WifiManager wmR = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wmR != null) wifiOn = wmR.isWifiEnabled();
                ConnectivityManager cmR = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cmR != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Network active = cmR.getActiveNetwork();
                    NetworkCapabilities caps = active != null ? cmR.getNetworkCapabilities(active) : null;
                    if (caps != null) {
                        mobileOn = caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);
                        routerWifiOn = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && joinedHotspotNetwork == null;
                    }
                }
                LocationManager lmR = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
                if (lmR != null) {
                    locOn = lmR.isProviderEnabled(LocationManager.GPS_PROVIDER)
                        || lmR.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
                }
            } catch (Exception ignored) {}
            radio.put("wifiEnabled", wifiOn);
            radio.put("mobileDataOn", mobileOn);
            radio.put("routerWifiOn", routerWifiOn);
            radio.put("locationEnabled", locOn);

            out.put("hotspot", hotspot);
            out.put("radio", radio);
            if (!lastPeerId.isEmpty() && lastPeerAtMs > 0L) {
                JSONObject lp = new JSONObject();
                lp.put("deviceId", lastPeerId);
                lp.put("deviceName", lastPeerName);
                lp.put("code", lastPeerCode);
                lp.put("ip", lastPeerIp);
                lp.put("url", lastPeerUrl);
                lp.put("atMs", lastPeerAtMs);
                out.put("lastConnectedPeer", lp);
            }
            out.put("sharedFiles", sArr);
            out.put("receivedFiles", rArr);
            synchronized (completedLock) {
                if (lastCompletedBatchId > 0L && !lastCompletedFiles.isEmpty()) {
                    JSONObject lc = new JSONObject();
                    lc.put("id", lastCompletedBatchId);
                    lc.put("direction", lastCompletedDirection);
                    lc.put("atMs", lastCompletedAtMs);
                    JSONArray lcArr = new JSONArray();
                    for (ReceivedEntry r : lastCompletedFiles) {
                        JSONObject o = new JSONObject();
                        o.put("name", r.name);
                        o.put("sizeBytes", r.sizeBytes);
                        o.put("savedAt", r.savedAt);
                        lcArr.put(o);
                    }
                    lc.put("files", lcArr);
                    out.put("lastCompleted", lc);
                }
            }
            out.put("bytesSent", bytesSent.get());
            out.put("bytesReceived", bytesReceived.get());
            out.put("activeTransfers", activeTransfers.get());
            return out.toString();
        } catch (Exception e) {
            return "{\"running\":false}";
        }
    }

    private String readStreamString(InputStream is) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[2048];
        int n;
        while ((n = is.read(buf)) != -1) {
            baos.write(buf, 0, n);
            if (baos.size() > 262144) break;
        }
        return baos.toString("UTF-8");
    }

    private String readLineAscii(InputStream in) throws Exception {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\r') continue;
            if (c == '\n') break;
            buf.write(c);
            if (buf.size() > 8192) break;
        }
        if (c == -1 && buf.size() == 0) return null;
        return buf.toString("UTF-8");
    }

    private String safeUrlDecode(String raw) {
        if (raw == null) return "";
        try {
            return URLDecoder.decode(raw, "UTF-8");
        } catch (Exception ignored) {
            return raw;
        }
    }

    private void handleClient(Socket socket) {
        try {
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(120000);
            BufferedInputStream in = new BufferedInputStream(socket.getInputStream(), 65536);
            BufferedOutputStream out = new BufferedOutputStream(socket.getOutputStream(), 65536);

            String requestLine = readLineAscii(in);
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.ROOT);
            String fullPath = parts[1];

            long contentLength = -1;
            boolean isChunked = false;
            boolean expectContinue = false;
            String line;
            while ((line = readLineAscii(in)) != null && !line.isEmpty()) {
                String lower = line.toLowerCase(Locale.ROOT);
                if (lower.startsWith("content-length:")) {
                    try {
                        contentLength = Long.parseLong(line.substring(15).trim());
                    } catch (Exception ignored) {}
                } else if (lower.startsWith("transfer-encoding:") && lower.contains("chunked")) {
                    isChunked = true;
                } else if (lower.startsWith("expect:") && lower.contains("100-continue")) {
                    expectContinue = true;
                }
            }

            if (expectContinue) {
                out.write("HTTP/1.1 100 Continue\r\n\r\n".getBytes(StandardCharsets.UTF_8));
                out.flush();
            }

            String path = fullPath;
            String query = "";
            int qIdx = fullPath.indexOf('?');
            if (qIdx >= 0) {
                path = fullPath.substring(0, qIdx);
                query = fullPath.substring(qIdx + 1);
            }

            if ("OPTIONS".equals(method)) {
                out.write(("HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                out.flush();
            } else if ("GET".equals(method) && "/".equals(path)) {
                sendPortalHtml(out);
            } else if ("GET".equals(method) && "/pk-discover".equals(path)) {
                sendJson(out, buildIdentityJson());
            } else if ("POST".equals(method) && "/pk-connect".equals(path)) {
                String fromName = "PhoneKhati Peer";
                String fromCode = "0000";
                String fromId = "";
                int fromPort = 8787;
                for (String kv : query.split("&")) {
                    if (kv.startsWith("from=")) fromName = safeUrlDecode(kv.substring(5));
                    else if (kv.startsWith("code=")) fromCode = safeUrlDecode(kv.substring(5));
                    else if (kv.startsWith("id=")) fromId = safeUrlDecode(kv.substring(3));
                    else if (kv.startsWith("port=")) {
                        try { fromPort = Integer.parseInt(kv.substring(5)); } catch (Exception ignored) {}
                    }
                }
                String senderIp = socket.getInetAddress() != null ? socket.getInetAddress().getHostAddress() : "";
                if (!fromId.isEmpty() && !fromId.equals(deviceId) && !senderIp.isEmpty()) {
                    peers.put(fromId, new PeerEntry(fromId, fromName, "", fromCode, senderIp, fromPort, 0, System.currentTimeMillis(), "direct"));
                    lastPeerId = fromId;
                    lastPeerName = fromName;
                    lastPeerCode = fromCode;
                    lastPeerIp = senderIp;
                    lastPeerUrl = "http://" + senderIp + ":" + fromPort;
                    lastPeerAtMs = System.currentTimeMillis();
                }
                toast(fromName + " (PK-" + fromCode + ") আপনার সাথে যুক্ত হয়েছে");
                sendJson(out, buildIdentityJson());
            } else if ("GET".equals(method) && "/files.json".equals(path)) {
                sendJson(out, getStatusJson());
            } else if ("GET".equals(method) && path.startsWith("/download/")) {
                int id = Integer.parseInt(path.substring("/download/".length()));
                sendSharedFile(out, id);
            } else if ("POST".equals(method) && "/upload".equals(path)) {
                String rawName = "Received_" + System.currentTimeMillis();
                String from = "";
                for (String kv : query.split("&")) {
                    if (kv.startsWith("name=")) {
                        rawName = safeUrlDecode(kv.substring(5));
                    } else if (kv.startsWith("from=")) {
                        from = safeUrlDecode(kv.substring(5));
                    }
                }
                receiveUploadedFile(in, out, rawName, from, contentLength, isChunked);
            } else {
                String notFound = "Not Found";
                byte[] b = notFound.getBytes(StandardCharsets.UTF_8);
                out.write(("HTTP/1.1 404 Not Found\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                out.write(b);
                out.flush();
            }
        } catch (Exception ignored) {
        } finally {
            try { socket.close(); } catch (Exception ignored) {}
        }
    }

    private void sendJson(OutputStream out, String json) throws Exception {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        String headers = "HTTP/1.1 200 OK\r\n"
            + "Content-Type: application/json; charset=UTF-8\r\n"
            + "Access-Control-Allow-Origin: *\r\n"
            + "Content-Length: " + bytes.length + "\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.UTF_8));
        out.write(bytes);
        out.flush();
    }

    private void sendSharedFile(OutputStream out, int id) throws Exception {
        SharedEntry target = null;
        for (SharedEntry e : sharedFiles) {
            if (e.id == id) {
                target = e;
                break;
            }
        }
        if (target == null) {
            sendJson(out, "{\"error\":\"File not found\"}");
            return;
        }

        activeTransfers.incrementAndGet();
        InputStream fis = null;
        try {
            fis = openEntryInputStream(target);
            if (fis == null) return;
            String encodedName = URLEncoder.encode(target.name, "UTF-8").replace("+", "%20");
            String safeAscii = target.name.replaceAll("[^a-zA-Z0-9._-]", "_");
            StringBuilder h = new StringBuilder();
            h.append("HTTP/1.1 200 OK\r\n");
            h.append("Content-Type: ").append(target.mime).append("\r\n");
            h.append("Access-Control-Allow-Origin: *\r\n");
            h.append("Content-Disposition: attachment; filename=\"").append(safeAscii)
                .append("\"; filename*=UTF-8''").append(encodedName).append("\r\n");
            if (target.sizeBytes >= 0) {
                h.append("Content-Length: ").append(target.sizeBytes).append("\r\n");
            }
            h.append("Connection: close\r\n\r\n");
            out.write(h.toString().getBytes(StandardCharsets.UTF_8));

            byte[] buf = new byte[65536];
            int n;
            while ((n = fis.read(buf)) != -1) {
                out.write(buf, 0, n);
                bytesSent.addAndGet(n);
            }
            out.flush();
        } finally {
            activeTransfers.decrementAndGet();
            try { if (fis != null) fis.close(); } catch (Exception ignored) {}
        }
    }

    private long copyChunkedBody(InputStream in, OutputStream dest) throws Exception {
        long total = 0;
        byte[] buf = new byte[65536];
        while (true) {
            String sizeLine = readLineAscii(in);
            if (sizeLine == null) break;
            int semi = sizeLine.indexOf(';');
            if (semi >= 0) sizeLine = sizeLine.substring(0, semi);
            sizeLine = sizeLine.trim();
            if (sizeLine.isEmpty()) continue;
            long chunkSize = Long.parseLong(sizeLine, 16);
            if (chunkSize <= 0) break;
            long rem = chunkSize;
            while (rem > 0) {
                int toRead = (int) Math.min(buf.length, rem);
                int n = in.read(buf, 0, toRead);
                if (n <= 0) return total;
                dest.write(buf, 0, n);
                total += n;
                bytesReceived.addAndGet(n);
                rem -= n;
            }
            // consume trailing CRLF
            readLineAscii(in);
        }
        return total;
    }

    private void receiveUploadedFile(InputStream in, OutputStream out, String rawName, String from, long contentLength, boolean isChunked) throws Exception {
        String safeName = rawName.replaceAll("[/\\\\:*?\"<>|]", "_").trim();
        if (safeName.isEmpty()) safeName = "Received_" + System.currentTimeMillis();

        activeTransfers.incrementAndGet();
        long total = 0;
        OutputStream dest = null;
        ContentValues pendingValues = null;
        Uri insertedUri = null;
        ContentResolver resolver = context.getContentResolver();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                String mime = guessMimeFromName(safeName);
                try {
                    pendingValues = new ContentValues();
                    pendingValues.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    pendingValues.put(MediaStore.Downloads.MIME_TYPE, mime);
                    pendingValues.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/PhoneKhati");
                    pendingValues.put(MediaStore.Downloads.IS_PENDING, 1);
                    insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, pendingValues);
                    if (insertedUri != null) dest = resolver.openOutputStream(insertedUri);
                } catch (Exception ignored) {}
                // Some OEM MediaStore providers reject certain MIME types (e.g. .apk) — retry with octet-stream
                if (dest == null) {
                    try {
                        if (insertedUri != null) {
                            try { resolver.delete(insertedUri, null, null); } catch (Exception ignored) {}
                        }
                        pendingValues = new ContentValues();
                        pendingValues.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        pendingValues.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
                        pendingValues.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/PhoneKhati");
                        pendingValues.put(MediaStore.Downloads.IS_PENDING, 1);
                        insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, pendingValues);
                        if (insertedUri != null) dest = resolver.openOutputStream(insertedUri);
                    } catch (Exception ignored) {}
                }
                // Ultimate fallback: app-private Downloads/PhoneKhati folder (never fails)
                if (dest == null) {
                    insertedUri = null;
                    pendingValues = null;
                    File dir = new File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "PhoneKhati");
                    if (!dir.exists()) dir.mkdirs();
                    dest = new FileOutputStream(new File(dir, safeName));
                }
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "PhoneKhati");
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, safeName);
                dest = new FileOutputStream(f);
            }

            if (dest == null) {
                sendJson(out, "{\"ok\":false,\"error\":\"Cannot open destination\"}");
                return;
            }

            if (isChunked) {
                total = copyChunkedBody(in, dest);
            } else {
                byte[] buf = new byte[65536];
                long remaining = contentLength >= 0 ? contentLength : Long.MAX_VALUE;
                while (remaining > 0) {
                    int toRead = (int) Math.min(buf.length, remaining);
                    int n = in.read(buf, 0, toRead);
                    if (n <= 0) break;
                    dest.write(buf, 0, n);
                    total += n;
                    bytesReceived.addAndGet(n);
                    if (contentLength >= 0) remaining -= n;
                }
            }
            dest.flush();
            dest.close();
            dest = null;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && insertedUri != null && pendingValues != null) {
                pendingValues.clear();
                pendingValues.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(insertedUri, pendingValues, null, null);
            }

            String stamp = new SimpleDateFormat("hh:mm a", Locale.US).format(new Date());
            ReceivedEntry rec = new ReceivedEntry(safeName, total, stamp);
            receivedFiles.add(0, rec);
            recordCompletedReceivedFile(rec);
            String prefix = (from != null && !from.isEmpty()) ? (from + " থেকে ") : "";
            toast(prefix + "ফাইল রিসিভ হয়েছে: Downloads/PhoneKhati/" + safeName);
            sendJson(out, "{\"ok\":true,\"name\":" + JSONObject.quote(safeName) + ",\"bytes\":" + total + "}");
        } catch (Exception e) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && insertedUri != null) {
                try { resolver.delete(insertedUri, null, null); } catch (Exception ignored) {}
            }
            String err = "{\"ok\":false,\"error\":" + JSONObject.quote(e.getMessage() != null ? e.getMessage() : "write error") + "}";
            String headers = "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nContent-Length: " + err.getBytes(StandardCharsets.UTF_8).length + "\r\nConnection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            out.write(err.getBytes(StandardCharsets.UTF_8));
            out.flush();
        } finally {
            activeTransfers.decrementAndGet();
            try { if (dest != null) dest.close(); } catch (Exception ignored) {}
        }
    }

    private void sendPortalHtml(OutputStream out) throws Exception {
        String safeTitle = deviceName.replace("<", "&lt;").replace(">", "&gt;");
        String html = "<!doctype html><html lang='bn'><head><meta charset='utf-8'>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<title>ফোন খাঁটি — দ্রুত শেয়ার (" + safeTitle + ")</title>"
            + "<style>body{margin:0;background:#060A10;color:#F1F5F9;font-family:system-ui,-apple-system,sans-serif;padding:18px}"
            + ".card{background:#0C121B;border:1px solid #1E293B;border-radius:16px;padding:16px;margin-bottom:14px}"
            + "h1{font-size:20px;margin:0 0 4px;color:#22D3EE}h2{font-size:15px;margin:0 0 10px}"
            + ".item{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #1E293B}"
            + ".item:last-child{border:0}.name{font-size:13px;word-break:break-all}.sz{font-size:11px;color:#94A3B8}"
            + "a.btn,button.btn{background:#22D3EE;color:#060A10;text-decoration:none;border:0;border-radius:10px;padding:9px 14px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap}"
            + "input[type=file]{width:100%;margin:8px 0 12px;color:#CBD5E1}#st{font-size:12px;color:#34D399;margin-top:8px}"
            + "</style></head><body>"
            + "<div class='card'><h1>" + safeTitle + "</h1><div class='sz'>আইডি: PK-" + radarCode + " · ১০০% অ্যাড-মুক্ত অফলাইন Wi-Fi ট্রান্সফার</div></div>"
            + "<div class='card'><h2>এই ফোন থেকে ফাইল নিন</h2><div id='list' class='sz'>লোড হচ্ছে...</div></div>"
            + "<div class='card'><h2>এই ফোনে ফাইল পাঠান</h2>"
            + "<input id='f' type='file' multiple>"
            + "<button class='btn' onclick='up()'>ফাইল পাঠান</button><div id='st'></div></div>"
            + "<script>"
            + "function fmt(b){if(b<0)return '';if(b>1e9)return (b/1e9).toFixed(2)+' GB';if(b>1e6)return (b/1e6).toFixed(1)+' MB';if(b>1e3)return (b/1e3).toFixed(0)+' KB';return b+' B';}"
            + "async function load(){const r=await fetch('/files.json');const d=await r.json();const el=document.getElementById('list');"
            + "if(!d.sharedFiles.length){el.textContent='এখনও কোনো ফাইল যোগ করা হয়নি।';return;}"
            + "el.innerHTML=d.sharedFiles.map(x=>`<div class='item'><div><div class='name'>${x.name}</div><div class='sz'>${fmt(x.sizeBytes)}</div></div><a class='btn' href='/download/${x.id}'>ডাউনলোড</a></div>`).join('');}"
            + "async function up(){const files=document.getElementById('f').files;const st=document.getElementById('st');if(!files.length){st.textContent='আগে ফাইল সিলেক্ট করুন';return;}"
            + "for(let i=0;i<files.length;i++){const fl=files[i];st.textContent=`পাঠানো হচ্ছে (${i+1}/${files.length}): ${fl.name}...`;"
            + "await fetch('/upload?name='+encodeURIComponent(fl.name),{method:'POST',body:fl});}"
            + "st.textContent='সম্পন্ন! Downloads/PhoneKhati ফোল্ডারে সেভ হয়েছে।';document.getElementById('f').value='';}"
            + "load();setInterval(load,4000);"
            + "</script></body></html>";

        byte[] bytes = html.getBytes(StandardCharsets.UTF_8);
        String headers = "HTTP/1.1 200 OK\r\n"
            + "Content-Type: text/html; charset=UTF-8\r\n"
            + "Content-Length: " + bytes.length + "\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.UTF_8));
        out.write(bytes);
        out.flush();
    }
}
