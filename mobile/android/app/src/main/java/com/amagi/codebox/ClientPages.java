package com.amagi.codebox;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.HashMap;
import java.util.Map;

/**
 * The APK owns every top-level document. Only remote API calls, the sandboxed
 * session frame and its resources go to the selected host. Keeping its actual
 * origin lets WebView enforce SameSite/HttpOnly for both fetch and WebSocket.
 */
final class ClientPages extends WebViewClient {
    static final String HOME = "https://codebox.invalid";
    static final String ROOT = "/_codebox_android_/";
    private final MainActivity owner;
    private final AssetManager assets;

    ClientPages(MainActivity owner) {
        this.owner = owner;
        assets = owner.getAssets();
    }

    static boolean validOrigin(String value) {
        try {
            URI uri = new URI(value);
            String host = uri.getHost();
            return value.length() <= 300 && host != null && !"codebox.invalid".equalsIgnoreCase(host)
                && !host.endsWith(".") && uri.getUserInfo() == null
                && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                && uri.getPort() != 0 && uri.getPort() <= 65535
                && value.equals(uri.getScheme() + "://" + uri.getRawAuthority());
        } catch (Exception invalid) {
            return false;
        }
    }

    static boolean isClient(String url, String origin) {
        Uri uri = Uri.parse(url);
        return matches(uri, origin) && ROOT.equals(uri.getEncodedPath()) && uri.getQuery() == null;
    }

    private static boolean matches(Uri uri, String origin) {
        return origin.equals(uri.getScheme() + "://" + uri.getEncodedAuthority());
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        // App-initiated loadUrl() does not pass through this method. Never
        // promote a frame link, external page or custom scheme to the app.
        return request.isForMainFrame() || !matches(request.getUrl(), owner.origin);
    }

    @Override public void onPageFinished(WebView view, String url) {
        if (isClient(url, owner.origin)) owner.deliverPort(view);
    }

    private static WebResourceResponse deny() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden",
            null, new ByteArrayInputStream(new byte[0]));
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String origin = owner.origin;
        Uri url = request.getUrl();
        if (!matches(url, origin)) return deny();
        String path = url.getEncodedPath();
        if (path == null) return deny();
        if (!path.startsWith(ROOT)) {
            if (HOME.equals(origin) || request.isForMainFrame()) return deny();
            return null;
        }

        String asset = path.substring(ROOT.length());
        if (!"GET".equals(request.getMethod())) return deny();
        if (request.isForMainFrame()) {
            if (!asset.isEmpty() || url.getQuery() != null) return deny();
            asset = "index.html";
        } else if (!asset.matches("assets/[A-Za-z0-9_.-]+\\.(js|css|svg|png|woff2)")) {
            return deny();
        }
        String type = asset.endsWith(".js") ? "text/javascript" :
            asset.endsWith(".css") ? "text/css" : asset.endsWith(".svg") ? "image/svg+xml" :
            asset.endsWith(".png") ? "image/png" : asset.endsWith(".woff2") ? "font/woff2" : "text/html";
        try {
            InputStream content = assets.open(asset);
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Referrer-Policy", "same-origin");
            headers.put("X-Content-Type-Options", "nosniff");
            if (request.isForMainFrame()) {
                String ws = origin.replaceFirst("^http", "ws");
                headers.put("Content-Security-Policy", "default-src 'none'; base-uri 'none'; form-action 'none'; "
                    + "frame-ancestors 'none'; script-src " + origin + ROOT + "assets/; "
                    + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob:; "
                    + "font-src 'self'; frame-src 'self'; connect-src 'self' " + ws);
            }
            return new WebResourceResponse(type, "utf-8", 200, "OK", headers, content);
        } catch (IOException missing) {
            return deny(); // Never fetch missing JS or HTML from the remote service.
        }
    }

    @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
        owner.recreate();
        return true;
    }
}
