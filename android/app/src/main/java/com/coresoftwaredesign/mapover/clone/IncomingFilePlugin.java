package com.coresoftwaredesign.mapover.clone;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

@CapacitorPlugin(name = "IncomingFile")
public class IncomingFilePlugin extends Plugin {
    private static JSObject pendingFile = null;
    private static IncomingFilePlugin instance = null;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void getPendingFile(PluginCall call) {
        if (pendingFile != null) {
            JSObject result = pendingFile;
            pendingFile = null;
            call.resolve(result);
        } else {
            call.resolve(new JSObject());
        }
    }

    public static void handleIntent(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;

        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }

        if (uri == null) return;

        try {
            ContentResolver resolver = context.getContentResolver();
            String fileName = queryFileName(resolver, uri);
            if (fileName == null || fileName.isEmpty()) {
                fileName = "shared_file.kmz";
            }

            File dir = new File(context.getCacheDir(), "incoming");
            if (!dir.exists()) dir.mkdirs();

            String safeName = fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
            File outFile = new File(dir, System.currentTimeMillis() + "_" + safeName);

            try (InputStream in = resolver.openInputStream(uri);
                 FileOutputStream out = new FileOutputStream(outFile)) {
                if (in == null) return;
                byte[] buf = new byte[16384];
                int len;
                while ((len = in.read(buf)) > 0) {
                    out.write(buf, 0, len);
                }
            }

            JSObject payload = new JSObject();
            payload.put("path", outFile.getAbsolutePath());
            payload.put("name", fileName);
            payload.put("mimeType", resolver.getType(uri));

            if (instance != null && instance.hasListeners("incomingFile")) {
                instance.notifyListeners("incomingFile", payload);
            } else {
                pendingFile = payload;
            }
        } catch (Exception ignored) {
        }
    }

    private static String queryFileName(ContentResolver resolver, Uri uri) {
        if ("content".equals(uri.getScheme())) {
            try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) return cursor.getString(idx);
                }
            } catch (Exception ignored) {
            }
        }
        String last = uri.getLastPathSegment();
        return last != null ? last : "shared_file.kmz";
    }
}
