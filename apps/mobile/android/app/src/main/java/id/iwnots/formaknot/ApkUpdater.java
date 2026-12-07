package id.iwnots.formaknot;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Downloads the signed release APK, verifies it, and hands it to the system package installer
 * (ADR-007). Android itself enforces that the new APK is signed with the same certificate as the
 * installed app, so a tampered APK can never replace FormaKnot even if every check here passed.
 */
final class ApkUpdater {
    static final String PHASE_IDLE = "idle";
    static final String PHASE_DOWNLOADING = "downloading";
    static final String PHASE_VERIFYING = "verifying";
    static final String PHASE_NEEDS_PERMISSION = "needs_permission";
    static final String PHASE_INSTALLING = "installing";
    static final String PHASE_ERROR = "error";

    private final Activity activity;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private volatile String phase = PHASE_IDLE;
    private volatile long downloaded = 0;
    private volatile long total = 0;
    private volatile String error = null;
    private volatile File readyApk = null;

    ApkUpdater(Activity activity) {
        this.activity = activity;
    }

    synchronized boolean start(String url) {
        if (PHASE_DOWNLOADING.equals(phase) || PHASE_VERIFYING.equals(phase)) return false;
        if (!ApkUpdateLogic.isAllowedApkUrl(url)) {
            fail("rejected");
            return false;
        }
        phase = PHASE_DOWNLOADING;
        downloaded = 0;
        total = 0;
        error = null;
        readyApk = null;
        executor.execute(() -> run(url));
        return true;
    }

    String statusJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("phase", phase);
            o.put("downloaded", downloaded);
            o.put("total", total);
            o.put("error", error == null ? JSONObject.NULL : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"phase\":\"error\",\"downloaded\":0,\"total\":0,\"error\":\"failed\"}";
        }
    }

    /** Opens the system installer for the verified APK. Also used to retry after granting permission. */
    boolean install() {
        File apk = readyApk;
        if (apk == null || !apk.isFile()) return false;
        activity.runOnUiThread(() -> launchInstaller(apk));
        return true;
    }

    private void fail(String code) {
        error = code;
        phase = PHASE_ERROR;
    }

    private File updatesDir() {
        File dir = new File(activity.getCacheDir(), "updates");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    private void run(String url) {
        File dir = updatesDir();
        File[] old = dir.listFiles();
        if (old != null) {
            for (File f : old) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
        File part = new File(dir, ApkUpdateLogic.APK_NAME + ".part");
        File apk = new File(dir, ApkUpdateLogic.APK_NAME);
        try {
            String sums = new String(downloadSmall(ApkUpdateLogic.checksumsUrlFor(url)), StandardCharsets.UTF_8);
            String expected = ApkUpdateLogic.parseChecksum(sums, ApkUpdateLogic.APK_NAME);
            if (expected == null) {
                fail("checksum_missing");
                return;
            }

            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            HttpURLConnection conn = open(url);
            try {
                long len = conn.getContentLengthLong();
                if (len > ApkUpdateLogic.MAX_APK_BYTES) {
                    fail("too_large");
                    return;
                }
                total = Math.max(len, 0);
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        downloaded += n;
                        if (downloaded > ApkUpdateLogic.MAX_APK_BYTES) {
                            fail("too_large");
                            return;
                        }
                        digest.update(buf, 0, n);
                        out.write(buf, 0, n);
                    }
                }
            } finally {
                conn.disconnect();
            }
            if (total > 0 && downloaded != total) {
                fail("network");
                return;
            }

            phase = PHASE_VERIFYING;
            if (!ApkUpdateLogic.digestMatches(expected, ApkUpdateLogic.toHex(digest.digest()))) {
                fail("checksum");
                return;
            }
            if (!part.renameTo(apk)) {
                fail("failed");
                return;
            }
            String problem = checkArchive(apk);
            if (problem != null) {
                fail(problem);
                return;
            }
            readyApk = apk;
            activity.runOnUiThread(() -> launchInstaller(apk));
        } catch (java.io.IOException e) {
            fail("network");
        } catch (Exception e) {
            fail("failed");
        } finally {
            if (!PHASE_NEEDS_PERMISSION.equals(phase) && !PHASE_INSTALLING.equals(phase) && part.exists()) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
            }
        }
    }

    /** Streams a small text file (the checksum list) with a hard size cap. */
    private byte[] downloadSmall(String url) throws Exception {
        if (url == null) throw new IllegalArgumentException("bad url");
        HttpURLConnection conn = open(url);
        try (InputStream in = conn.getInputStream()) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
                if (out.size() > ApkUpdateLogic.MAX_SUMS_BYTES) throw new java.io.IOException("checksums too large");
            }
            return out.toByteArray();
        } finally {
            conn.disconnect();
        }
    }

    private HttpURLConnection open(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(30_000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Accept", "application/octet-stream");
        int code = conn.getResponseCode();
        URL finalUrl = conn.getURL();
        if (code != HttpURLConnection.HTTP_OK
            || !ApkUpdateLogic.isAllowedDownloadHost(finalUrl.getProtocol(), finalUrl.getHost())) {
            conn.disconnect();
            throw new java.io.IOException("unexpected response");
        }
        return conn;
    }

    /** Returns an error code, or null when the downloaded file is an acceptable update of this app. */
    @SuppressWarnings("deprecation")
    private String checkArchive(File apk) {
        try {
            PackageManager pm = activity.getPackageManager();
            PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), 0);
            if (archive == null) return "invalid_apk";
            if (!activity.getPackageName().equals(archive.packageName)) return "wrong_package";
            PackageInfo installed = pm.getPackageInfo(activity.getPackageName(), 0);
            long candidate = Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
            long current = Build.VERSION.SDK_INT >= 28 ? installed.getLongVersionCode() : installed.versionCode;
            return ApkUpdateLogic.isNewerVersionCode(candidate, current) ? null : "not_newer";
        } catch (Exception e) {
            return "invalid_apk";
        }
    }

    private void launchInstaller(File apk) {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
                phase = PHASE_NEEDS_PERMISSION;
                Intent settings = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())
                );
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(settings);
                return;
            }
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            phase = PHASE_INSTALLING;
            activity.startActivity(intent);
        } catch (Exception e) {
            fail("failed");
        }
    }
}
