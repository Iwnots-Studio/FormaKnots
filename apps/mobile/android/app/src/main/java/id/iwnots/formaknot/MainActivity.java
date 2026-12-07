package id.iwnots.formaknot;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int MAX_SHARED_FILE_BYTES = 24 * 1024 * 1024;
    private static final String PREFS_NAME = "formaknot_android_prefs";
    private static final String KEY_SAVE_TREE_URI = "default_save_tree_uri";
    private static final String KEY_SAVE_TREE_LABEL = "default_save_tree_label";

    private final ArrayList<JSONObject> pendingSharedFiles = new ArrayList<>();
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private ApkUpdater apkUpdater;

    private ActivityResultLauncher<Intent> createDocumentLauncher;
    private ActivityResultLauncher<Intent> pickFolderLauncher;
    private volatile File pendingSaveSourceFile;
    private volatile String pendingSaveDisplayName;
    private volatile String pendingSaveMimeType;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        createDocumentLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                File source = pendingSaveSourceFile;
                String fallbackName = pendingSaveDisplayName != null ? pendingSaveDisplayName : "output";
                pendingSaveSourceFile = null;
                pendingSaveDisplayName = null;
                pendingSaveMimeType = null;

                if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                    cleanupTempFile(source);
                    dispatchJsEvent("formaknot:android-save-result", buildResultJson("cancelled", fallbackName, null, null));
                    return;
                }
                Uri destUri = result.getData().getData();
                if (source == null || !source.exists()) {
                    dispatchJsEvent("formaknot:android-save-result", buildResultJson("error", fallbackName, null, "Source export file not found."));
                    return;
                }
                ioExecutor.execute(() -> copyFileToUriAndNotify(source, destUri, fallbackName, null));
            }
        );

        pickFolderLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                    dispatchJsEvent("formaknot:android-folder-changed", buildFolderJson(null, null));
                    return;
                }
                Uri treeUri = result.getData().getData();
                try {
                    int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    getContentResolver().takePersistableUriPermission(treeUri, flags);
                    String label = extractTreeFolderLabel(treeUri);
                    SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                    prefs.edit()
                        .putString(KEY_SAVE_TREE_URI, treeUri.toString())
                        .putString(KEY_SAVE_TREE_LABEL, label)
                        .apply();
                    dispatchJsEvent("formaknot:android-folder-changed", buildFolderJson(treeUri.toString(), label));
                } catch (Exception ex) {
                    dispatchJsEvent("formaknot:android-folder-changed", buildFolderJson(null, null));
                }
            }
        );

        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            apkUpdater = new ApkUpdater(this);
            this.bridge.getWebView().addJavascriptInterface(new SharedFilesBridge(), "FormaKnotAndroid");
        }
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    @Override
    public void onDestroy() {
        ioExecutor.shutdownNow();
        super.onDestroy();
    }

    private void cleanupTempFile(File file) {
        if (file != null && file.exists()) {
            try {
                // Only clean files inside our own app cache dir
                File cacheDir = getCacheDir();
                if (file.getCanonicalPath().startsWith(cacheDir.getCanonicalPath())) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                }
            } catch (Exception ignored) {
            }
        }
    }

    private JSONObject buildResultJson(String status, String name, String folder, String message) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("status", status);
            if (name != null) obj.put("name", name);
            if (folder != null) obj.put("folder", folder);
            if (message != null) obj.put("message", message);
        } catch (Exception ignored) {
        }
        return obj;
    }

    private JSONObject buildFolderJson(String uri, String label) {
        JSONObject obj = new JSONObject();
        try {
            if (uri != null) obj.put("uri", uri);
            if (label != null) obj.put("label", label);
        } catch (Exception ignored) {
        }
        return obj;
    }

    private void dispatchJsEvent(String eventName, JSONObject detail) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        String payload = detail != null ? detail.toString() : "{}";
        String js = "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + payload + " }));";
        this.bridge.getWebView().post(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private String resolveDisplayName(Uri uri, String fallbackName) {
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0 && cursor.getString(idx) != null) {
                    return cursor.getString(idx);
                }
            }
        } catch (Exception ignored) {
        }
        return fallbackName;
    }

    private String extractTreeFolderLabel(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            if (docId != null) {
                int colon = docId.indexOf(':');
                String raw = colon >= 0 ? docId.substring(colon + 1) : docId;
                if (raw.isEmpty() && docId.startsWith("primary")) return "Internal Storage";
                if (!raw.isEmpty()) return raw;
            }
        } catch (Exception ignored) {
        }
        return "Selected Folder";
    }

    private Uri getPersistedSaveTreeUri() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String raw = prefs.getString(KEY_SAVE_TREE_URI, null);
        if (raw == null || raw.isEmpty()) return null;
        try {
            Uri target = Uri.parse(raw);
            List<UriPermission> perms = getContentResolver().getPersistedUriPermissions();
            for (UriPermission p : perms) {
                if (p.getUri().equals(target) && p.isWritePermission()) {
                    return target;
                }
            }
            prefs.edit().remove(KEY_SAVE_TREE_URI).remove(KEY_SAVE_TREE_LABEL).apply();
        } catch (Exception ignored) {
        }
        return null;
    }

    private void copyFileToUriAndNotify(File source, Uri destUri, String fallbackName, String folderLabel) {
        try (InputStream in = new FileInputStream(source);
             OutputStream out = getContentResolver().openOutputStream(destUri, "wt")) {
            if (out == null) {
                throw new IllegalStateException("Cannot open destination output stream.");
            }
            byte[] buf = new byte[32768];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            out.flush();
            String finalName = resolveDisplayName(destUri, fallbackName);
            dispatchJsEvent("formaknot:android-save-result", buildResultJson("saved", finalName, folderLabel, null));
        } catch (Exception ex) {
            dispatchJsEvent("formaknot:android-save-result", buildResultJson("error", fallbackName, folderLabel, ex.getMessage()));
        } finally {
            cleanupTempFile(source);
        }
    }

    private void launchCreateDocumentPicker(File source, String fileName, String mimeType) {
        pendingSaveSourceFile = source;
        pendingSaveDisplayName = fileName;
        pendingSaveMimeType = mimeType;
        runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mimeType != null && !mimeType.isEmpty() ? mimeType : "*/*");
            intent.putExtra(Intent.EXTRA_TITLE, fileName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    Uri downloadsRoot = DocumentsContract.buildRootUri("com.android.providers.downloads.documents", "downloads");
                    intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, downloadsRoot);
                } catch (Exception ignored) {
                }
            }
            createDocumentLauncher.launch(intent);
        });
    }

    @SuppressWarnings("deprecation")
    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        ArrayList<Uri> uris = new ArrayList<>();

        if (Intent.ACTION_SEND.equals(action)) {
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri != null) uris.add(uri);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> multi = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (multi != null) uris.addAll(multi);
        } else if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) {
            uris.add(intent.getData());
        }

        if (uris.isEmpty()) return;

        synchronized (pendingSharedFiles) {
            for (Uri uri : uris) {
                JSONObject item = readUriAsJson(uri);
                if (item != null) {
                    pendingSharedFiles.add(item);
                }
            }
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().post(() ->
                this.bridge.getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('formaknot:android-shared-ready'));",
                    null
                )
            );
        }
    }

    private JSONObject readUriAsJson(Uri uri) {
        ContentResolver cr = getContentResolver();
        String name = "shared_file";
        try (Cursor cursor = cr.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0 && cursor.getString(idx) != null) {
                    name = cursor.getString(idx);
                }
            }
        } catch (Exception ignored) {
        }

        String mime = cr.getType(uri);
        if (mime == null) mime = "application/octet-stream";

        try (InputStream is = cr.openInputStream(uri)) {
            if (is == null) return null;
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int total = 0;
            int n;
            while ((n = is.read(buf)) != -1) {
                total += n;
                if (total > MAX_SHARED_FILE_BYTES) {
                    return null;
                }
                baos.write(buf, 0, n);
            }
            JSONObject obj = new JSONObject();
            obj.put("name", name);
            obj.put("mime", mime);
            obj.put("data_base64", Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP));
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static final String RELEASES_PATH_ROOT = "/Iwnots-Studio/FormaKnots/releases";

    static boolean isAllowedReleaseUrl(String url) {
        if (url == null || url.length() > 2048) return false;
        for (int i = 0; i < url.length(); i++) {
            char ch = url.charAt(i);
            if (ch <= 0x20 || ch == 0x7f || ch == '\\') return false;
        }
        Uri uri;
        try {
            uri = Uri.parse(url);
        } catch (Exception e) {
            return false;
        }
        if (!"https".equals(uri.getScheme())) return false;
        if (!"github.com".equals(uri.getHost())) return false;
        if (uri.getPort() != -1 || uri.getUserInfo() != null) return false;
        if (uri.getQuery() != null || uri.getFragment() != null) return false;
        String path = uri.getPath();
        if (path == null) return false;
        if (!(path.equals(RELEASES_PATH_ROOT) || path.startsWith(RELEASES_PATH_ROOT + "/"))) return false;
        for (String seg : path.split("/")) {
            if (seg.equals("..") || seg.equals(".")) return false;
        }
        return true;
    }

    private class SharedFilesBridge {
        /**
         * Opens a FormaKnot release page or asset in the system browser (ADR-006 D6).
         * Validated here as well as in TypeScript: only https://github.com/Iwnots-Studio/FormaKnots/releases[/...].
         */
        @JavascriptInterface
        public boolean openExternalUrl(String url) {
            if (!isAllowedReleaseUrl(url)) return false;
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        /** ADR-007: downloads the signed release APK (URL validated natively) and opens the system installer. */
        @JavascriptInterface
        public boolean startApkUpdate(String url) {
            return apkUpdater != null && apkUpdater.start(url);
        }

        @JavascriptInterface
        public String getApkUpdateStatusJson() {
            return apkUpdater == null ? "{\"phase\":\"idle\",\"downloaded\":0,\"total\":0,\"error\":null}" : apkUpdater.statusJson();
        }

        /** Re-opens the installer for an already verified APK (after granting "install unknown apps"). */
        @JavascriptInterface
        public boolean installDownloadedApk() {
            return apkUpdater != null && apkUpdater.install();
        }

        @JavascriptInterface
        public String consumeSharedFilesJson() {
            synchronized (pendingSharedFiles) {
                if (pendingSharedFiles.isEmpty()) return "";
                JSONArray arr = new JSONArray(pendingSharedFiles);
                pendingSharedFiles.clear();
                return arr.toString();
            }
        }

        @JavascriptInterface
        public String getDefaultSaveFolderJson() {
            Uri tree = getPersistedSaveTreeUri();
            if (tree == null) return "";
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String label = prefs.getString(KEY_SAVE_TREE_LABEL, extractTreeFolderLabel(tree));
            return buildFolderJson(tree.toString(), label).toString();
        }

        @JavascriptInterface
        public void pickDefaultSaveFolder() {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                intent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                );
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Uri current = getPersistedSaveTreeUri();
                    if (current != null) {
                        intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, current);
                    }
                }
                pickFolderLauncher.launch(intent);
            });
        }

        @JavascriptInterface
        public void clearDefaultSaveFolder() {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String raw = prefs.getString(KEY_SAVE_TREE_URI, null);
            if (raw != null && !raw.isEmpty()) {
                try {
                    getContentResolver().releasePersistableUriPermission(
                        Uri.parse(raw),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    );
                } catch (Exception ignored) {
                }
            }
            prefs.edit().remove(KEY_SAVE_TREE_URI).remove(KEY_SAVE_TREE_LABEL).apply();
            dispatchJsEvent("formaknot:android-folder-changed", buildFolderJson(null, null));
        }

        @JavascriptInterface
        public void saveFileToUserLocation(String cacheFileUri, String suggestedName, String mimeType, boolean forcePicker) {
            String safeName = (suggestedName != null && !suggestedName.trim().isEmpty()) ? suggestedName.trim() : "formaknot_output";
            String resolvedMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "application/octet-stream";

            File sourceFile = null;
            if (cacheFileUri != null && !cacheFileUri.isEmpty()) {
                Uri parsed = Uri.parse(cacheFileUri);
                String path = parsed.getPath();
                if (path != null) {
                    sourceFile = new File(path);
                }
            }
            if (sourceFile == null || !sourceFile.exists()) {
                dispatchJsEvent("formaknot:android-save-result", buildResultJson("error", safeName, null, "Temporary export file missing."));
                return;
            }

            final File readySource = sourceFile;
            if (!forcePicker) {
                Uri treeUri = getPersistedSaveTreeUri();
                if (treeUri != null) {
                    SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                    String folderLabel = prefs.getString(KEY_SAVE_TREE_LABEL, extractTreeFolderLabel(treeUri));
                    ioExecutor.execute(() -> {
                        try {
                            Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(
                                treeUri,
                                DocumentsContract.getTreeDocumentId(treeUri)
                            );
                            Uri created = DocumentsContract.createDocument(
                                getContentResolver(),
                                parentDocUri,
                                resolvedMime,
                                safeName
                            );
                            if (created != null) {
                                copyFileToUriAndNotify(readySource, created, safeName, folderLabel);
                                return;
                            }
                        } catch (Exception ignored) {
                        }
                        // Fallback to interactive picker if tree folder became unavailable
                        launchCreateDocumentPicker(readySource, safeName, resolvedMime);
                    });
                    return;
                }
            }

            launchCreateDocumentPicker(readySource, safeName, resolvedMime);
        }
    }
}
