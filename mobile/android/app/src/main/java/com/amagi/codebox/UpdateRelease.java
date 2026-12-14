package com.amagi.codebox;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;

final class UpdateRelease {
    private static final String REPO = "runrunrain/amagi-codebox";
    final String version, notes;
    final int code;
    private final String digest;
    private final long size;

    private UpdateRelease(String tag, JSONObject asset, String body) throws Exception {
        version = tag.substring(1);
        code = versionCode(tag);
        digest = asset.getString("digest");
        size = asset.getLong("size");
        if (!digest.matches("sha256:[a-f0-9]{64}") || size <= 0 || size > 128L * 1024 * 1024
                || !"uploaded".equals(asset.getString("state"))) throw new IOException();
        String summary = body.split("(?m)^## ", 2)[0].replaceAll("(?m)^### .*", "").replace("\u0060", "").trim();
        notes = summary.length() > 500 ? summary.substring(0, 500) + "…" : summary;
    }

    // Keep in sync with scripts/version.mjs. Only accept stable release tags.
    static int versionCode(String tag) throws IOException {
        if (!tag.matches("v(0|[1-9][0-9]{0,3})(\\.(0|[1-9][0-9]{0,2})){2}")) throw new IOException();
        String[] parts = tag.substring(1).split("\\.");
        long value = Long.parseLong(parts[0]) * 1000000 + Integer.parseInt(parts[1]) * 1000
            + Integer.parseInt(parts[2]);
        if (value < 1 || value > 2100000000) throw new IOException();
        return (int) value;
    }

    static UpdateRelease latest() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        fetch("https://api.github.com/repos/" + REPO + "/releases/latest", bytes, 1024 * 1024);
        return parse(new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8)), BuildConfig.VERSION_CODE);
    }

    static UpdateRelease parse(JSONObject release, int installed) throws Exception {
        if (release.getBoolean("draft") || release.getBoolean("prerelease")) return null;
        String tag = release.getString("tag_name");
        if (versionCode(tag) <= installed) return null;
        JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (filename(tag).equals(asset.getString("name"))) {
                return new UpdateRelease(tag, asset, release.optString("body"));
            }
        }
        throw new IOException("Missing APK");
    }

    private static String filename(String tag) { return "amagi-codebox-" + tag + "-android.apk"; }

    void download(File temp) throws Exception {
        String tag = "v" + version;
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        try (OutputStream out = new java.security.DigestOutputStream(new FileOutputStream(temp), sha)) {
            fetch("https://github.com/" + REPO + "/releases/download/" + tag + "/" + filename(tag), out, size);
        }
        StringBuilder actual = new StringBuilder("sha256:");
        for (byte b : sha.digest()) actual.append(String.format(Locale.ROOT, "%02x", b));
        if (temp.length() != size || !digest.contentEquals(actual)) throw new SecurityException();
    }

    private static void fetch(String address, OutputStream out, long limit) throws IOException {
        URL url = new URL(address);
        for (int hop = 0; hop < 4; hop++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || !(host.equals("github.com") || host.equals("api.github.com")
                    || host.equals("release-assets.githubusercontent.com") || host.equals("objects.githubusercontent.com"))) {
                throw new IOException();
            }
            HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(20000);
                conn.setUseCaches(false);
                conn.setRequestProperty("User-Agent", "Amagi-CodeBox-Android/" + BuildConfig.VERSION_NAME);
                int status = conn.getResponseCode();
                if (status == 301 || status == 302 || status == 307 || status == 308) {
                    url = new URL(url, conn.getHeaderField("Location"));
                    continue;
                }
                if (status != 200 || conn.getContentLengthLong() > limit) throw new IOException();
                try (InputStream in = conn.getInputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (Thread.currentThread().isInterrupted() || (limit -= n) < 0) throw new IOException();
                        out.write(buf, 0, n);
                    }
                }
                return;
            } finally {
                conn.disconnect();
            }
        }
        throw new IOException();
    }
}
