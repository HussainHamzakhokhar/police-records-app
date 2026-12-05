package pk.policerecords.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;

/**
 * Native helpers for the Police Records app. Everything stays on the phone:
 * - backup:  copies the private SQLite file to a location the user picks (Android file picker)
 * - restore: user picks a .db file -> validated -> current DB saved as safety copy -> replaced
 * - autoBackup: one private copy per day, last 7 kept
 * - print: renders an HTML record sheet with Android's print service (includes "Save as PDF")
 * No permissions are needed: the Storage Access Framework grants access per file.
 */
@CapacitorPlugin(name = "PoliceNative")
public class PoliceNativePlugin extends Plugin {

    private static final String DB_FILE = "police_recordsSQLite.db";
    private static final String[] REQUIRED = { "fir_records", "fir_accused", "fir_workflow", "misaal_records", "misaal_movements" };
    private static final int KEEP_AUTO = 7;
    private static WebView printView; // held until printing has started

    private File dbFile() {
        return getContext().getDatabasePath(DB_FILE);
    }

    private File autoDir() {
        File d = new File(getContext().getFilesDir(), "auto_backups");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private File candidateFile() {
        return new File(getContext().getCacheDir(), "restore_candidate.db");
    }

    private static String ts() {
        return new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
    }

    private static void copy(InputStream in, OutputStream out) throws Exception {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        out.flush();
    }

    private static void copyFile(File src, File dst) throws Exception {
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) {
            copy(in, out);
        }
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        return uri.getLastPathSegment();
    }

    private static String friendlyLocation(Uri uri, String name) {
        String path = uri.getPath() == null ? "" : uri.getPath();
        // e.g. /document/primary:Download/police_records_backup.db -> Download/police_records_backup.db
        int i = path.lastIndexOf(':');
        if (i >= 0 && i < path.length() - 1) return path.substring(i + 1);
        String auth = uri.getAuthority() == null ? "" : uri.getAuthority();
        if (auth.contains("google.android.apps.docs")) return "Google Drive / " + name;
        return name;
    }

    /** Opens the file read-only and checks it is a Police Records database. */
    private JSObject validate(File f) {
        JSObject r = new JSObject();
        r.put("valid", false);
        if (!f.exists() || f.length() < 512) {
            r.put("error", "empty file");
            return r;
        }
        SQLiteDatabase db = null;
        try {
            db = SQLiteDatabase.openDatabase(f.getAbsolutePath(), null, SQLiteDatabase.OPEN_READONLY);
            try (Cursor c = db.rawQuery("PRAGMA integrity_check", null)) {
                if (!c.moveToFirst() || !"ok".equalsIgnoreCase(c.getString(0))) {
                    r.put("error", "integrity check failed");
                    return r;
                }
            }
            for (String t : REQUIRED) {
                try (Cursor c = db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name=?", new String[] { t })) {
                    if (!c.moveToFirst()) {
                        r.put("error", "missing table " + t);
                        return r;
                    }
                }
            }
            try (Cursor c = db.rawQuery("SELECT COUNT(*) FROM fir_records", null)) {
                c.moveToFirst();
                r.put("firCount", c.getInt(0));
            }
            try (Cursor c = db.rawQuery("SELECT COUNT(*) FROM misaal_records", null)) {
                c.moveToFirst();
                r.put("misaalCount", c.getInt(0));
            }
            r.put("valid", true);
        } catch (Exception e) {
            r.put("error", e.getMessage());
        } finally {
            if (db != null) db.close();
        }
        return r;
    }

    private void pruneAuto() {
        File[] files = autoDir().listFiles((d, n) -> n.startsWith("police_records_auto_"));
        if (files == null || files.length <= KEEP_AUTO) return;
        Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (int i = KEEP_AUTO; i < files.length; i++) files[i].delete();
    }

    // ---------------- automatic daily backup ----------------
    @PluginMethod
    public void autoBackup(PluginCall call) {
        JSObject r = new JSObject();
        try {
            File db = dbFile();
            if (!db.exists() || db.length() == 0) {
                r.put("created", false);
                call.resolve(r);
                return;
            }
            String day = new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date());
            File[] today = autoDir().listFiles((d, n) -> n.startsWith("police_records_auto_" + day));
            if (today != null && today.length > 0) {
                r.put("created", false);
                call.resolve(r);
                return;
            }
            File out = new File(autoDir(), "police_records_auto_" + ts() + ".db");
            copyFile(db, out);
            pruneAuto();
            r.put("created", true);
            r.put("name", out.getName());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Auto backup failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void listAutoBackups(PluginCall call) {
        JSArray arr = new JSArray();
        File[] files = autoDir().listFiles((d, n) -> n.endsWith(".db"));
        if (files != null) {
            Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
            for (File f : files) {
                JSObject o = new JSObject();
                o.put("name", f.getName());
                o.put("size", f.length());
                o.put("modified", f.lastModified());
                arr.put(o);
            }
        }
        JSObject r = new JSObject();
        r.put("backups", arr);
        call.resolve(r);
    }

    @PluginMethod
    public void dbInfo(PluginCall call) {
        JSObject r = new JSObject();
        r.put("path", dbFile().getAbsolutePath());
        r.put("size", dbFile().exists() ? dbFile().length() : 0);
        call.resolve(r);
    }

    // ---------------- manual backup: save the .db where the user chooses ----------------
    @PluginMethod
    public void saveDatabase(PluginCall call) {
        if (!dbFile().exists()) {
            call.reject("Database file not found");
            return;
        }
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/octet-stream");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "police_records_backup_" + ts() + ".db"));
        startActivityForResult(call, i, "onSaveDatabase");
    }

    @ActivityCallback
    private void onSaveDatabase(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        Uri uri = result.getData().getData();
        try (InputStream in = new FileInputStream(dbFile()); OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            copy(in, out);
            String name = displayName(uri);
            r.put("saved", true);
            r.put("displayName", name);
            r.put("location", friendlyLocation(uri, name));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Backup failed: " + e.getMessage());
        }
    }

    // ---------------- save a text file (CSV export) ----------------
    @PluginMethod
    public void saveText(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("mime", "text/plain"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "export.txt"));
        startActivityForResult(call, i, "onSaveText");
    }

    @ActivityCallback
    private void onSaveText(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        Uri uri = result.getData().getData();
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            r.put("saved", true);
            r.put("displayName", displayName(uri));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Save failed: " + e.getMessage());
        }
    }

    // ---------------- restore ----------------
    @PluginMethod
    public void pickBackup(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        startActivityForResult(call, i, "onPickBackup");
    }

    @ActivityCallback
    private void onPickBackup(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject();
            r.put("cancelled", true);
            call.resolve(r);
            return;
        }
        Uri uri = result.getData().getData();
        File cand = candidateFile();
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(cand)) {
            copy(in, out);
        } catch (Exception e) {
            call.reject("Could not read file: " + e.getMessage());
            return;
        }
        JSObject r = validate(cand);
        r.put("displayName", displayName(uri));
        call.resolve(r);
    }

    @PluginMethod
    public void validateAuto(PluginCall call) {
        String name = call.getString("name", "");
        File f = new File(autoDir(), name);
        if (name.contains("/") || !f.exists()) {
            call.reject("Backup not found");
            return;
        }
        call.resolve(validate(f));
    }

    /** JS must close its database connection before calling this. */
    @PluginMethod
    public void restoreFrom(PluginCall call) {
        String source = call.getString("source", "picked");
        File src;
        if ("auto".equals(source)) {
            String name = call.getString("name", "");
            if (name.contains("/")) {
                call.reject("Bad name");
                return;
            }
            src = new File(autoDir(), name);
        } else {
            src = candidateFile();
        }
        JSObject check = validate(src);
        if (!check.getBool("valid")) {
            call.reject("Invalid backup: " + check.getString("error"));
            return;
        }
        try {
            File db = dbFile();
            // 1. safety copy of the current records (kept alongside automatic backups)
            File safety = null;
            if (db.exists() && db.length() > 0) {
                safety = new File(autoDir(), "police_records_before_restore_" + ts() + ".db");
                copyFile(db, safety);
            }
            // 2. replace the database file (via temp file, then rename)
            File parent = db.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            File tmp = new File(parent, DB_FILE + ".restoring");
            copyFile(src, tmp);
            for (String suffix : new String[] { "-journal", "-wal", "-shm" }) {
                new File(db.getAbsolutePath() + suffix).delete();
            }
            if (db.exists() && !db.delete()) throw new Exception("could not replace database");
            if (!tmp.renameTo(db)) throw new Exception("could not move restored file");
            if ("picked".equals(source)) candidateFile().delete();
            JSObject r = new JSObject();
            r.put("restored", true);
            r.put("firCount", check.getInteger("firCount"));
            r.put("misaalCount", check.getInteger("misaalCount"));
            if (safety != null) r.put("safetyCopy", safety.getName());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Restore failed: " + e.getMessage());
        }
    }

    // ---------------- printing / PDF ----------------
    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = call.getString("html", "");
        String job = call.getString("jobName", "Police_Record");
        Activity activity = getActivity();
        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                WebView wv = new WebView(activity);
                wv.getSettings().setJavaScriptEnabled(false);
                wv.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager pm = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(job);
                        PrintAttributes attrs = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
                        pm.print(job, adapter, attrs);
                        printView = null;
                        call.resolve();
                    }
                });
                printView = wv;
                // base URL lets the sheet load the bundled Urdu font offline
                wv.loadDataWithBaseURL("file:///android_asset/public/", html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject("Print failed: " + e.getMessage());
            }
        });
    }
}
