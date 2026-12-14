package com.amagi.codebox;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class AppUpdates {
    private static final long HOUR = 3600000L;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private boolean busy, foreground, manual, awaitingPermission;
    private Runnable pending;
    private AlertDialog dialog;

    AppUpdates(Activity activity, SharedPreferences prefs) {
        this.activity = activity;
        this.prefs = prefs;
    }

    void pause() { foreground = false; }

    void resume() {
        foreground = true;
        if (pending != null) {
            Runnable action = pending;
            pending = null;
            action.run();
        } else if (awaitingPermission) {
            awaitingPermission = false;
            if (activity.getPackageManager().canRequestPackageInstalls()) install();
            else toast("未允许安装更新，可稍后重新检查");
        } else {
            check(false);
        }
    }

    void close() {
        worker.shutdownNow();
        pending = null;
        if (dialog != null) dialog.dismiss();
    }

    private void ui(Runnable action) {
        activity.runOnUiThread(() -> {
            if (worker.isShutdown() || activity.isFinishing()) return;
            if (foreground) action.run();
            else pending = action;
        });
    }

    private void toast(String text) { Toast.makeText(activity, text, Toast.LENGTH_SHORT).show(); }

    void check(boolean requested) {
        if (BuildConfig.DEBUG) {
            if (requested) toast("调试版不支持安装正式版更新");
            return;
        }
        if (dialog != null && dialog.isShowing()) return;
        if (busy) {
            if (requested) { manual = true; toast("正在检查更新…"); }
            return;
        }
        long remaining = prefs.getLong("nextUpdateCheck", 0) - System.currentTimeMillis();
        if (!requested && remaining > 0 && remaining <= 12 * HOUR) return;
        busy = true;
        manual = requested;
        if (manual) toast("正在检查更新…");
        worker.execute(() -> {
            try {
                UpdateRelease release = UpdateRelease.latest();
                ui(() -> {
                    busy = false;
                    schedule(12 * HOUR);
                    if (release == null) {
                        if (manual) toast("已是最新版本 v" + BuildConfig.VERSION_NAME);
                        return;
                    }
                    dialog = new AlertDialog.Builder(activity).setTitle("发现新版本 v" + release.version)
                        .setMessage("当前版本 v" + BuildConfig.VERSION_NAME + "\n\n" + release.notes)
                        .setNegativeButton("稍后", null)
                        .setPositiveButton("下载并安装", (d, which) -> download(release)).show();
                });
            } catch (Exception error) {
                ui(() -> {
                    busy = false;
                    schedule(HOUR / 2);
                    if (manual) toast("检查更新失败，请确认可以访问 GitHub 后重试");
                });
            }
        });
    }

    private void schedule(long delay) {
        prefs.edit().putLong("nextUpdateCheck", System.currentTimeMillis() + delay).apply();
    }

    private void download(UpdateRelease release) {
        busy = true;
        dialog = new AlertDialog.Builder(activity).setTitle("正在更新至 v" + release.version)
            .setMessage("正在下载并校验安装包…").setNegativeButton("取消", null).show();
        AlertDialog progress = dialog;
        java.util.concurrent.Future<?> task = worker.submit(() -> {
            File temp = null;
            try {
                temp = File.createTempFile("upgrade-", ".apk", activity.getCacheDir());
                release.download(temp);
                verify(temp, release);
                if (Thread.currentThread().isInterrupted()) return;
                if (!temp.renameTo(UpdateProvider.apk(activity))) throw new IOException();
                ui(() -> {
                    if (!progress.isShowing()) return;
                    progress.dismiss();
                    if (activity.getPackageManager().canRequestPackageInstalls()) install();
                    else askPermission();
                });
            } catch (Exception error) {
                ui(() -> {
                    if (!progress.isShowing()) return;
                    progress.dismiss();
                    toast(error instanceof SecurityException ? "安装包校验失败，已阻止安装" : "下载失败，请检查网络和存储空间后重试");
                });
            } finally {
                if (temp != null) temp.delete();
            }
        });
        progress.setOnDismissListener(d -> { busy = false; task.cancel(true); });
    }

    @SuppressWarnings("deprecation")
    private void verify(File file, UpdateRelease release) throws Exception {
        PackageManager pm = activity.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo apk = pm.getPackageArchiveInfo(file.getPath(), flags);
        if (apk == null || !activity.getPackageName().equals(apk.packageName)
                || !release.version.equals(apk.versionName) || release.code <= BuildConfig.VERSION_CODE
                || (Build.VERSION.SDK_INT >= 28 ? apk.getLongVersionCode() : apk.versionCode) != release.code) {
            throw new SecurityException();
        }
        PackageInfo installed = pm.getPackageInfo(activity.getPackageName(), flags);
        android.content.pm.Signature[] from, to;
        if (Build.VERSION.SDK_INT >= 28) {
            if (apk.signingInfo == null || installed.signingInfo == null) throw new SecurityException();
            from = installed.signingInfo.getApkContentsSigners();
            to = apk.signingInfo.getApkContentsSigners();
        } else {
            from = installed.signatures;
            to = apk.signatures;
        }
        if (from == null || to == null || from.length != 1 || to.length != 1 || !from[0].equals(to[0])) {
            throw new SecurityException();
        }
    }

    private void askPermission() {
        dialog = new AlertDialog.Builder(activity).setTitle("允许安装应用更新")
            .setMessage("请在系统设置中允许 Amagi CodeBox 安装应用，返回后将继续安装已验证的更新。")
            .setNegativeButton("取消", null)
            .setPositiveButton("前往设置", (d, which) -> {
                try {
                    awaitingPermission = true;
                    activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName())));
                } catch (RuntimeException unavailable) {
                    awaitingPermission = false;
                    toast("请在系统设置中允许安装应用后重试");
                }
            }).show();
    }

    private void install() {
        try {
            if (!UpdateProvider.apk(activity).isFile()) throw new IOException();
            activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateProvider.URI, UpdateProvider.MIME)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (Exception error) {
            toast("无法启动系统安装程序，请重新检查更新");
        }
    }
}
