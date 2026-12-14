package com.amagi.codebox;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.net.URI;

public final class MainActivity extends Activity {
    private static final int CAMERA = 1;
    private static final int FILES = 2;
    private WebView web;
    private FrameLayout frame;
    private PermissionRequest cameraRequest;
    private ValueCallback<Uri[]> fileRequest;
    private WebMessagePort port;
    private SharedPreferences prefs;
    private AppUpdates updates;
    private String pendingCode = "";
    private String deviceName;
    private String label = "";
    private int generation;
    private boolean ready;
    volatile String origin = ClientPages.HOME;

    // The Vue client only runs from bundled assets. ClientPages enforces the
    // document origin and CSP, and there is no addJavascriptInterface bridge.
    @android.annotation.SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("client", MODE_PRIVATE);
        updates = new AppUpdates(this, prefs);
        deviceName = prefs.getString("device", Build.MODEL);
        frame = new FrameLayout(this);
        web = new WebView(this);
        web.setSaveEnabled(false);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        frame.addView(web);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        applyAppearance();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new ClientPages(this));
        web.setWebChromeClient(new Chrome());
        show(ClientPages.HOME);
    }

    private void show(String target) {
        generation++;
        ready = false;
        if (port != null) { port.close(); port = null; }
        if (cameraRequest != null) { cameraRequest.deny(); cameraRequest = null; }
        if (fileRequest != null) { fileRequest.onReceiveValue(null); fileRequest = null; }
        origin = target;
        if (ClientPages.HOME.equals(origin)) {
            pendingCode = "";
            label = "";
        }
        web.setKeepScreenOn(false);
        web.loadUrl(origin + ClientPages.ROOT + "#/connect");
        int current = generation;
        web.postDelayed(() -> {
            if (current == generation && !ready && !isFinishing() && !isDestroyed()) {
                showLoadError();
            }
        }, 12000);
    }

    private void showLoadError() {
        new AlertDialog.Builder(this).setTitle("无法启动界面")
            .setMessage("请更新 Android 系统 WebView，然后重新打开 Amagi CodeBox。")
            .setPositiveButton("重试", (d, which) -> show(ClientPages.HOME))
            .setNegativeButton("退出", (d, which) -> finish()).show();
    }

    // Only the packaged top-level document gets a MessagePort. No global
    // JavaScript interface is injected into third-party session iframes.
    void deliverPort(WebView view) {
        if (port != null || view != web || !ClientPages.isClient(web.getUrl(), origin)) return;
        view.clearHistory();
        int page = generation;
        WebMessagePort[] pair = web.createWebMessageChannel();
        port = pair[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort sender, WebMessage message) {
                if (page != generation || sender != port || !ClientPages.isClient(web.getUrl(), origin)) return;
                try {
                    String data = message.getData();
                    if (data == null || data.length() > 8192) return;
                    receive(new JSONObject(data));
                } catch (JSONException | IllegalArgumentException invalid) {
                    toast("请求格式有误，请重试");
                }
            }
        });
        try {
            JSONObject args = new JSONObject().put("theme", prefs.getString("theme", "system"))
                .put("awake", prefs.getBoolean("awake", false)).put("night", systemDark())
                .put("device", deviceName).put("code", pendingCode).put("label", label);
            if (ClientPages.HOME.equals(origin)) args.put("hosts", hosts());
            else args.put("projection", prefs.getString("device:" + origin, null));
            pendingCode = "";
            view.postWebMessage(new WebMessage(args.toString(), new WebMessagePort[]{pair[1]}), Uri.parse(origin));
        } catch (JSONException invalid) {
            showLoadError();
        }
    }

    private JSONArray hosts() {
        try {
            return new JSONArray(prefs.getString("hosts", "[]"));
        } catch (JSONException invalid) {
            return new JSONArray();
        }
    }

    private void updateHost(String address, String title, boolean remove) throws JSONException {
        JSONArray result = new JSONArray();
        if (!remove) result.put(new JSONObject().put("origin", address).put("label", title)
            .put("lastUsed", System.currentTimeMillis()));
        JSONArray previous = hosts();
        for (int i = 0; i < previous.length(); i++) {
            if (!address.equals(previous.getJSONObject(i).getString("origin"))) result.put(previous.get(i));
        }
        prefs.edit().putString("hosts", result.toString()).apply();
    }

    private void receive(JSONObject msg) throws JSONException {
        boolean home = ClientPages.HOME.equals(origin);
        switch (msg.getString("type")) {
            case "checkUpdate":
                updates.check(true);
                break;
            case "ready":
                ready = true;
                break;
            case "connect": {
                String address = msg.getString("origin");
                if (!home || !ClientPages.validOrigin(address)) return;
                // Cookies are scoped to host, not port. Do not silently send
                // an existing grant to another service on the same machine.
                JSONArray known = hosts();
                for (int i = 0; i < known.length(); i++) {
                    String other = known.getJSONObject(i).getString("origin");
                    if (!other.equals(address) && URI.create(address).getHost().equalsIgnoreCase(URI.create(other).getHost())) {
                        toast("同一电脑的地址已更改，请先忘记原连接");
                        return;
                    }
                }
                pendingCode = msg.optString("code");
                deviceName = msg.getString("device");
                label = msg.optString("label");
                show(address);
                break;
            }
            case "connected":
                if (home) return;
                deviceName = msg.optString("device", deviceName);
                prefs.edit().putString("device", deviceName).apply();
                JSONObject device = msg.optJSONObject("projection");
                if (device != null) {
                    JSONObject projection = new JSONObject().put("id", device.getString("id"))
                        .put("name", device.getString("name")).put("pairedAt", device.getString("pairedAt"));
                    prefs.edit().putString("device:" + origin, projection.toString()).apply();
                }
                updateHost(origin, label, false);
                CookieManager.getInstance().flush();
                break;
            case "revoked":
                if (!home) prefs.edit().remove("device:" + origin).apply();
                break;
            case "forget": {
                if (!home) return;
                String address = msg.getString("origin");
                if (!ClientPages.validOrigin(address)) return;
                CookieManager cookies = CookieManager.getInstance();
                cookies.setCookie(address, "amagi_codebox_device=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"
                    + (address.startsWith("https:") ? "; Secure" : ""), ok -> {
                        if (!ok) { toast("清除授权失败，请重试"); return; }
                        cookies.flush();
                        WebStorage.getInstance().deleteOrigin(address);
                        prefs.edit().remove("device:" + address).apply();
                        try {
                            updateHost(address, "", true);
                            if (port != null && ClientPages.HOME.equals(origin)) {
                                port.postMessage(new WebMessage(hosts().toString()));
                            }
                        } catch (JSONException ignored) { toast("清除记录失败"); }
                    });
                break;
            }
            case "home":
                if (!home) show(ClientPages.HOME);
                break;
            case "settings":
                String theme = msg.getString("theme");
                if (!theme.matches("system|light|dark")) return;
                prefs.edit().putString("theme", theme).putBoolean("awake", msg.getBoolean("awake")).apply();
                applyAppearance();
                break;
            case "workspace":
                web.setKeepScreenOn(msg.getBoolean("active") && prefs.getBoolean("awake", false));
                break;
            case "external":
                if (!home) openLink(msg.getString("url"));
                break;
            case "background":
                if (home) moveTaskToBack(true);
                break;
        }
    }

    private void openLink(String link) {
        URI uri = URI.create(link);
        if (link.length() > 2048 || uri.getHost() == null || uri.getUserInfo() != null
            || !("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) return;
        new AlertDialog.Builder(this).setTitle("用浏览器打开链接？").setMessage(uri.getRawAuthority())
            .setNegativeButton("取消", null).setPositiveButton("打开", (d, which) -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(link)).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException ignored) { toast("未找到浏览器"); }
            }).show();
    }

    private boolean systemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyAppearance() {
        String theme = prefs.getString("theme", "system");
        boolean dark = "dark".equals(theme) || ("system".equals(theme) && systemDark());
        int color = Color.parseColor(dark ? "#1C1B19" : "#FAF9F5");
        frame.setBackgroundColor(color);
        web.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT >= 30) {
            int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(dark ? 0 :
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        applyAppearance();
        if (port != null) port.postMessage(new WebMessage(systemDark() ? "dark" : "light"));
    }

    private void handleBack() {
        if (port == null) {
            if (ClientPages.HOME.equals(origin)) moveTaskToBack(true);
            else show(ClientPages.HOME);
            return;
        }
        web.evaluateJavascript("window.dispatchEvent(new Event('codebox-back'))", null);
    }
    // Pre-33 fallback. Newer systems register OnBackInvokedCallback in onCreate.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { handleBack(); }

    private void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private final class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request) {
            String[] resources = request.getResources();
            if (!ClientPages.HOME.equals(origin) || !ClientPages.HOME.equals(request.getOrigin().toString().replaceAll("/$", ""))
                || resources.length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])
                || cameraRequest != null) {
                request.deny();
            } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                request.grant(resources);
            } else {
                cameraRequest = request;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
            }
        }
        @Override public void onPermissionRequestCanceled(PermissionRequest request) {
            if (request == cameraRequest) cameraRequest = null;
        }
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileRequest != null) return false;
            boolean pairing = ClientPages.HOME.equals(origin);
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(pairing ? "image/*" : "*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !pairing && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                fileRequest = callback;
                startActivityForResult(pick, FILES);
                return true;
            } catch (ActivityNotFoundException ignored) { fileRequest = null; return false; }
        }
    }

    @Override public void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        if (code != FILES || fileRequest == null) return;
        java.util.ArrayList<Uri> items = new java.util.ArrayList<>();
        if (result == RESULT_OK && intent != null) {
            if (intent.getClipData() != null) {
                for (int i = 0; i < intent.getClipData().getItemCount(); i++) {
                    items.add(intent.getClipData().getItemAt(i).getUri());
                }
            } else items.add(intent.getData());
        }
        items.removeIf(uri -> uri == null || !"content".equals(uri.getScheme()));
        fileRequest.onReceiveValue(items.isEmpty() ? null : items.toArray(new Uri[0]));
        fileRequest = null;
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request != CAMERA || cameraRequest == null) return;
        if (ClientPages.HOME.equals(origin) && results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED)
            cameraRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else cameraRequest.deny();
        cameraRequest = null;
    }

    @Override protected void onPause() {
        updates.pause();
        web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        updates.resume();
    }
    @Override protected void onDestroy() {
        updates.close();
        generation++;
        if (port != null) port.close();
        if (fileRequest != null) fileRequest.onReceiveValue(null);
        frame.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
