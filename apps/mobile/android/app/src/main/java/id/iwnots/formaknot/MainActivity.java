package id.iwnots.formaknot;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int MAX_SHARED_FILE_BYTES = 24 * 1024 * 1024;
    private final ArrayList<JSONObject> pendingSharedFiles = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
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

    private class SharedFilesBridge {
        @JavascriptInterface
        public String consumeSharedFilesJson() {
            synchronized (pendingSharedFiles) {
                if (pendingSharedFiles.isEmpty()) return "";
                JSONArray arr = new JSONArray(pendingSharedFiles);
                pendingSharedFiles.clear();
                return arr.toString();
            }
        }
    }
}
