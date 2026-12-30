package com.phonekhati.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Ad-free, offline LAN HTTP/1.1 file sharing server for PhoneKhati (SHAREit alternative).
 * - Streams large videos, APKs, photos, and docs directly from Android ContentResolver URIs (64KB chunks, zero RAM bloat).
 * - Serves a clean Bengali mobile web portal so ANY phone can scan the QR code and send/receive files even without the app.
 * - Saves incoming uploaded files directly into Downloads/PhoneKhati/.
 * - Pure Java standard library (zero extra Gradle dependencies).
 */
public class PhoneKhatiShareServer {
    public static class SharedEntry {
        public final int id;
        public final Uri uri;
        public final String name;
        public final long sizeBytes;
        public final String mime;

        public SharedEntry(int id, Uri uri, String name, long sizeBytes, String mime) {
            this.id = id;
            this.uri = uri;
            this.name = name;
            this.sizeBytes = sizeBytes;
            this.mime = mime;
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

    private final Context context;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final CopyOnWriteArrayList<SharedEntry> sharedFiles = new CopyOnWriteArrayList<>();
    private final CopyOnWriteArrayList<ReceivedEntry> receivedFiles = new CopyOnWriteArrayList<>();
    private final AtomicInteger idGen = new AtomicInteger(1);
    private final AtomicLong bytesSent = new AtomicLong(0);
    private final AtomicLong bytesReceived = new AtomicLong(0);
    private final AtomicInteger activeTransfers = new AtomicInteger(0);

    private volatile boolean running = false;
    private volatile int port = 0;
    private ServerSocket serverSocket;
    private ExecutorService pool;
    private Thread acceptThread;

    public PhoneKhatiShareServer(Context context) {
        this.context = context;
    }

    private void toast(final String msg) {
        mainHandler.post(() -> Toast.makeText(context, msg, Toast.LENGTH_LONG).show());
    }

    public synchronized boolean start() {
        if (running) return true;
        int[] candidates = new int[]{8787, 8788, 8789, 8790, 0};
        ServerSocket ss = null;
        for (int p : candidates) {
            try {
                ss = new ServerSocket(p);
                break;
            } catch (Exception ignored) {}
        }
        if (ss == null) return false;

        this.serverSocket = ss;
        this.port = ss.getLocalPort();
        this.running = true;
        this.pool = Executors.newCachedThreadPool();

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
        return true;
    }

    public synchronized void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (Exception ignored) {}
        serverSocket = null;
        port = 0;
        if (pool != null) {
            pool.shutdownNow();
            pool = null;
        }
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
            String mime = cr.getType(uri);
            if (mime == null || mime.isEmpty()) mime = "application/octet-stream";

            // Avoid duplicate URI entries
            for (SharedEntry e : sharedFiles) {
                if (e.uri.equals(uri)) return;
            }
            sharedFiles.add(new SharedEntry(idGen.getAndIncrement(), uri, name, size, mime));
        } catch (Exception ignored) {}
    }

    public void removeSharedFile(int id) {
        for (SharedEntry e : sharedFiles) {
            if (e.id == id) {
                sharedFiles.remove(e);
                return;
            }
        }
    }

    public void clearSharedFiles() {
        sharedFiles.clear();
    }

    private List<String> getLocalUrls() {
        List<String> urls = new ArrayList<>();
        if (port <= 0) return urls;
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip != null && !ip.startsWith("127.")) {
                            String url = "http://" + ip + ":" + port;
                            // Prioritize hotspot / LAN ranges
                            if (ip.startsWith("192.168.")) urls.add(0, url);
                            else urls.add(url);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return urls;
    }

    public String getStatusJson() {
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

            out.put("running", running);
            out.put("port", port);
            out.put("primaryUrl", urls.isEmpty() ? "" : urls.get(0));
            out.put("urls", urlArr);
            out.put("sharedFiles", sArr);
            out.put("receivedFiles", rArr);
            out.put("bytesSent", bytesSent.get());
            out.put("bytesReceived", bytesReceived.get());
            out.put("activeTransfers", activeTransfers.get());
            return out.toString();
        } catch (Exception e) {
            return "{\"running\":false}";
        }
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

    private void handleClient(Socket socket) {
        try {
            socket.setSoTimeout(30000);
            BufferedInputStream in = new BufferedInputStream(socket.getInputStream(), 65536);
            BufferedOutputStream out = new BufferedOutputStream(socket.getOutputStream(), 65536);

            String requestLine = readLineAscii(in);
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.ROOT);
            String fullPath = parts[1];

            long contentLength = -1;
            String line;
            while ((line = readLineAscii(in)) != null && !line.isEmpty()) {
                String lower = line.toLowerCase(Locale.ROOT);
                if (lower.startsWith("content-length:")) {
                    try {
                        contentLength = Long.parseLong(line.substring(15).trim());
                    } catch (Exception ignored) {}
                }
            }

            String path = fullPath;
            String query = "";
            int qIdx = fullPath.indexOf('?');
            if (qIdx >= 0) {
                path = fullPath.substring(0, qIdx);
                query = fullPath.substring(qIdx + 1);
            }

            if ("GET".equals(method) && "/".equals(path)) {
                sendPortalHtml(out);
            } else if ("GET".equals(method) && "/files.json".equals(path)) {
                sendJson(out, getStatusJson());
            } else if ("GET".equals(method) && path.startsWith("/download/")) {
                int id = Integer.parseInt(path.substring("/download/".length()));
                sendSharedFile(out, id);
            } else if ("POST".equals(method) && "/upload".equals(path)) {
                String rawName = "Received_" + System.currentTimeMillis();
                for (String kv : query.split("&")) {
                    if (kv.startsWith("name=")) {
                        rawName = URLDecoder.decode(kv.substring(5), "UTF-8");
                    }
                }
                receiveUploadedFile(in, out, rawName, contentLength);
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
            fis = context.getContentResolver().openInputStream(target.uri);
            if (fis == null) return;
            String encodedName = URLEncoder.encode(target.name, "UTF-8").replace("+", "%20");
            String safeAscii = target.name.replaceAll("[^a-zA-Z0-9._-]", "_");
            StringBuilder h = new StringBuilder();
            h.append("HTTP/1.1 200 OK\r\n");
            h.append("Content-Type: ").append(target.mime).append("\r\n");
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

    private void receiveUploadedFile(InputStream in, OutputStream out, String rawName, long contentLength) throws Exception {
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
                pendingValues = new ContentValues();
                pendingValues.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                pendingValues.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
                pendingValues.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/PhoneKhati");
                pendingValues.put(MediaStore.Downloads.IS_PENDING, 1);
                insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, pendingValues);
                if (insertedUri != null) {
                    dest = resolver.openOutputStream(insertedUri);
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
            dest.flush();
            dest.close();
            dest = null;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && insertedUri != null && pendingValues != null) {
                pendingValues.clear();
                pendingValues.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(insertedUri, pendingValues, null, null);
            }

            String stamp = new SimpleDateFormat("hh:mm a", Locale.US).format(new Date());
            receivedFiles.add(0, new ReceivedEntry(safeName, total, stamp));
            toast("ফাইল রিসিভ হয়েছে: Downloads/PhoneKhati/" + safeName);
            sendJson(out, "{\"ok\":true,\"name\":" + JSONObject.quote(safeName) + ",\"bytes\":" + total + "}");
        } catch (Exception e) {
            sendJson(out, "{\"ok\":false}");
        } finally {
            activeTransfers.decrementAndGet();
            try { if (dest != null) dest.close(); } catch (Exception ignored) {}
        }
    }

    private void sendPortalHtml(OutputStream out) throws Exception {
        String html = "<!doctype html><html lang='bn'><head><meta charset='utf-8'>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<title>ফোন খাঁটি — দ্রুত শেয়ার</title>"
            + "<style>body{margin:0;background:#060A10;color:#F1F5F9;font-family:system-ui,-apple-system,sans-serif;padding:18px}"
            + ".card{background:#0C121B;border:1px solid #1E293B;border-radius:16px;padding:16px;margin-bottom:14px}"
            + "h1{font-size:20px;margin:0 0 4px;color:#22D3EE}h2{font-size:15px;margin:0 0 10px}"
            + ".item{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #1E293B}"
            + ".item:last-child{border:0}.name{font-size:13px;word-break:break-all}.sz{font-size:11px;color:#94A3B8}"
            + "a.btn,button.btn{background:#22D3EE;color:#060A10;text-decoration:none;border:0;border-radius:10px;padding:9px 14px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap}"
            + "input[type=file]{width:100%;margin:8px 0 12px;color:#CBD5E1}#st{font-size:12px;color:#34D399;margin-top:8px}"
            + "</style></head><body>"
            + "<div class='card'><h1>ফোন খাঁটি — দ্রুত শেয়ার</h1><div class='sz'>১০০% অ্যাড-মুক্ত অফলাইন Wi-Fi ফাইল ট্রান্সফার</div></div>"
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
