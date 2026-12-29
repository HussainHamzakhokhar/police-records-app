package pk.policerecords.app;

import android.provider.DocumentsContract;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.graphics.pdf.PdfRenderer;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.PushbackInputStream;
import java.nio.ByteBuffer;
import java.security.SecureRandom;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import androidx.core.content.FileProvider;
import java.io.ByteArrayOutputStream;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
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
 * - PDF: draws a record sheet into a PDF file, then view / share when the user asks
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
        String password = call.getString("password", "");
        if (password.length() < 8) {
            call.reject("A backup password is required");
            return;
        }
        // The encrypted copy is made and checked before the user picks a place. Preparing the key takes several
        // seconds on a slow phone; doing it afterwards could leave an empty file if the app was closed meanwhile.
        new Thread(() -> {
            try {
                SecretKey key;
                try (InputStream in = new BufferedInputStream(new FileInputStream(dbFile())); OutputStream out = new FileOutputStream(readyBackup())) {
                    key = encrypt(in, out, password);
                }
                verifyBackup(readyBackup(), dbFile(), key);
            } catch (Exception e) {
                readyBackup().delete();
                call.reject("Backup failed: " + e.getMessage());
                return;
            }
            getBridge().executeOnMainThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/octet-stream");
                i.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "police_records_backup_" + ts() + ".prb"));
                startActivityForResult(call, i, "onSaveDatabase");
            });
        }).start();
    }

    private File readyBackup() {
        return new File(getContext().getCacheDir(), "backup_ready.prb");
    }

    /** Opens the new backup again and compares it with the database, byte for byte. */
    private static void verifyBackup(File backup, File original, SecretKey key) throws Exception {
        MessageDigest made = MessageDigest.getInstance("SHA-256"), source = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(backup)); OutputStream out = new DigestOutputStream(new ByteArrayOutputStream() {
            @Override public synchronized void write(byte[] b, int off, int len) { }
        }, made)) {
            decrypt(in, out, null, key);
        }
        try (InputStream in = new FileInputStream(original)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) source.update(buf, 0, n);
        }
        if (!Arrays.equals(made.digest(), source.digest())) throw new Exception("the copy did not match");
    }

    @ActivityCallback
    private void onSaveDatabase(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            readyBackup().delete();
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        Uri uri = result.getData().getData();
        new Thread(() -> {
            File ready = readyBackup();
            try {
                if (ready.length() == 0) throw new Exception("please try again");
                long copied = 0;
                try (InputStream in = new FileInputStream(ready); OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); copied += n; }
                    out.flush();
                }
                if (copied != ready.length()) throw new Exception("the file was not written completely");
                String name = displayName(uri);
                r.put("saved", true);
                r.put("displayName", name);
                r.put("location", friendlyLocation(uri, name));
                call.resolve(r);
            } catch (Exception e) {
                // never leave a broken file that looks like a backup
                try { DocumentsContract.deleteDocument(getContext().getContentResolver(), uri); } catch (Exception ignored) { }
                call.reject("Backup failed: " + e.getMessage());
            } finally {
                ready.delete();
            }
        }).start();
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
        JSObject r;
        if (isEncrypted(cand)) {
            lockedFile().delete();
            if (!cand.renameTo(lockedFile())) {
                call.reject("Could not read file");
                return;
            }
            r = new JSObject();
            r.put("valid", false);
            r.put("encrypted", true);
        } else {
            r = validate(cand); // a plain .db backup made by version 1
        }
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

    // ---------------- PDF files (made on the phone, shared only when the user chooses to) ----------------
    private static final int PDF_WIDTH = 794;    // A4 at 96 dpi, the width the sheets are designed for
    private static final int PDF_MARGIN = 48;
    private static final int PDF_SLICE = 1027;   // sheet pixels per page; templates.js uses the same number
    private WebView pdfView;

    private File pdfDir() {
        File d = new File(getContext().getCacheDir(), "pdf");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private File pdfFile(String name) {
        if (name == null || !name.matches("[A-Za-z0-9._-]{1,100}\\.pdf") || name.contains("..")) return null;
        return new File(pdfDir(), name);
    }

    private static void clear(File dir) {
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) f.delete();
    }

    @PluginMethod
    public void generatePdf(PluginCall call) {
        String html = call.getString("html", "");
        File out = pdfFile(call.getString("filename"));
        if (out == null) {
            call.reject("Bad file name");
            return;
        }
        Handler main = new Handler(Looper.getMainLooper());
        main.post(() -> {
            try {
                int content = PDF_WIDTH - 2 * PDF_MARGIN;
                WebView wv = new WebView(getActivity());
                pdfView = wv;
                wv.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
                wv.getSettings().setJavaScriptEnabled(true); // only the page-break script inside our own sheet
                wv.getSettings().setBlockNetworkLoads(true);
                wv.getSettings().setTextZoom(100);
                wv.setInitialScale(100);
                wv.setVerticalScrollBarEnabled(false);
                wv.measure(View.MeasureSpec.makeMeasureSpec(content, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(PDF_SLICE, View.MeasureSpec.EXACTLY));
                wv.layout(0, 0, content, PDF_SLICE);
                long giveUp = System.currentTimeMillis() + 20000;
                wv.loadDataWithBaseURL("file:///android_asset/public/", html, "text/html", "UTF-8", null);
                Runnable[] poll = new Runnable[1];
                poll[0] = () -> wv.evaluateJavascript("(window.__PDF_READY__===true?window.__PDF_HEIGHT__:-1)", v -> {
                    double height = -1;
                    try { height = Double.parseDouble(v); } catch (Exception ignored) {}
                    if (height > 0) {
                        int h = (int) Math.ceil(height);
                        wv.measure(View.MeasureSpec.makeMeasureSpec(content, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
                        wv.layout(0, 0, content, h);
                        main.postDelayed(() -> writePdf(call, wv, h, out), 250); // one more layout pass
                    } else if (System.currentTimeMillis() > giveUp) {
                        closePdfView();
                        call.reject("The page did not finish loading");
                    } else main.postDelayed(poll[0], 120);
                });
                main.postDelayed(poll[0], 200);
            } catch (Exception e) {
                closePdfView();
                call.reject(e.getMessage());
            }
        });
    }

    private void closePdfView() {
        if (pdfView != null) pdfView.destroy();
        pdfView = null;
    }

    private void writePdf(PluginCall call, WebView wv, int height, File out) {
        PdfDocument doc = new PdfDocument();
        try {
            float scale = 595f / PDF_WIDTH;
            int pages = Math.max(1, (int) Math.ceil((height - 4) / (double) PDF_SLICE));
            Paint small = new Paint(Paint.ANTI_ALIAS_FLAG);
            small.setTextSize(8);
            small.setTextAlign(Paint.Align.CENTER);
            small.setColor(Color.DKGRAY);
            for (int i = 0; i < pages; i++) {
                PdfDocument.Page page = doc.startPage(new PdfDocument.PageInfo.Builder(595, 842, i + 1).create());
                Canvas c = page.getCanvas();
                c.save();
                c.scale(scale, scale);
                c.translate(PDF_MARGIN, PDF_MARGIN);
                c.clipRect(0, 0, PDF_WIDTH - 2 * PDF_MARGIN, PDF_SLICE);
                c.translate(0, -i * PDF_SLICE);
                wv.draw(c);
                c.restore();
                c.drawText("Page " + (i + 1) + " of " + pages, 297, 828, small);
                doc.finishPage(page);
            }
            try (OutputStream o = new FileOutputStream(out)) {
                doc.writeTo(o);
            }
            JSObject r = new JSObject();
            r.put("name", out.getName());
            r.put("title", out.getName().replace(".pdf", ""));
            r.put("pages", pages);
            r.put("size", out.length());
            call.resolve(r);
        } catch (Exception e) {
            out.delete();
            call.reject(e.getMessage());
        } finally {
            doc.close();
            closePdfView();
        }
    }

    private Uri shareable(PluginCall call) {
        File f = pdfFile(call.getString("name"));
        if (f == null || !f.exists()) {
            call.reject("The PDF is no longer there. Make it again.");
            return null;
        }
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
    }

    @PluginMethod
    public void viewPdf(PluginCall call) {
        Uri uri = shareable(call);
        if (uri == null) return;
        try {
            Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this phone can open PDF files");
        }
    }

    @PluginMethod
    public void sharePdf(PluginCall call) {
        Uri uri = shareable(call);
        if (uri == null) return;
        String title = call.getString("title", "PDF");
        Intent i = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_SUBJECT, title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri(title, uri));
        JSObject r = new JSObject();
        r.put("fallback", false);
        if (Boolean.TRUE.equals(call.getBoolean("whatsapp", false))) {
            for (String app : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
                try {
                    getActivity().startActivity(new Intent(i).setPackage(app));
                    call.resolve(r);
                    return;
                } catch (ActivityNotFoundException ignored) {}
            }
            r.put("fallback", true);
        }
        getActivity().startActivity(Intent.createChooser(i, title));
        call.resolve(r);
    }

    @PluginMethod
    public void cleanTemp(PluginCall call) {
        clear(pdfDir());
        clearCameraFiles();
        readyBackup().delete();
        call.resolve();
    }

    /** Photos taken for scanning are only needed until the text has been read. */
    @PluginMethod
    public void clearScanTemp(PluginCall call) {
        clearCameraFiles();
        call.resolve();
    }

    private void clearCameraFiles() {
        for (File dir : new File[] { getContext().getCacheDir(), getContext().getExternalCacheDir(), getContext().getExternalFilesDir(Environment.DIRECTORY_PICTURES) }) {
            File[] files = dir == null ? null : dir.listFiles((d, n) -> n.startsWith("JPEG_") && n.endsWith(".jpg"));
            if (files != null) for (File f : files) f.delete();
        }
    }

    // ---------------- opening a PDF for scanning ----------------
    private Uri openPdf;

    @PluginMethod
    public void pdfPage(PluginCall call) {
        if (call.getInt("page") != null && openPdf != null) {
            sendPage(call, call.getInt("page"));
            return;
        }
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf");
        startActivityForResult(call, i, "onPickPdf");
    }

    @ActivityCallback
    private void onPickPdf(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject();
            r.put("cancelled", true);
            call.resolve(r);
            return;
        }
        openPdf = result.getData().getData();
        sendPage(call, 1);
    }

    private void sendPage(PluginCall call, int number) {
        Uri uri = openPdf;
        new Thread(() -> {
            try (ParcelFileDescriptor fd = getContext().getContentResolver().openFileDescriptor(uri, "r"); PdfRenderer pdf = new PdfRenderer(fd)) {
                int n = Math.max(1, Math.min(pdf.getPageCount(), number));
                try (PdfRenderer.Page page = pdf.openPage(n - 1)) {
                    float k = 2200f / Math.max(page.getWidth(), page.getHeight());
                    Bitmap b = Bitmap.createBitmap(Math.round(page.getWidth() * k), Math.round(page.getHeight() * k), Bitmap.Config.ARGB_8888);
                    b.eraseColor(Color.WHITE);
                    page.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT);
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    b.compress(Bitmap.CompressFormat.JPEG, 92, out);
                    b.recycle();
                    JSObject r = new JSObject();
                    r.put("jpeg", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                    r.put("page", n);
                    r.put("pages", pdf.getPageCount());
                    call.resolve(r);
                }
            } catch (SecurityException e) {
                call.reject("This PDF is protected by a password");
            } catch (Exception e) {
                call.reject("This PDF could not be opened");
            }
        }).start();
    }

    // ---------------- screenshots and screen recording ----------------
    /** Blocked from the first moment (MainActivity); the app lifts this only when the Admin's setting allows it. */
    @PluginMethod
    public void setCapture(PluginCall call) {
        boolean allowed = Boolean.TRUE.equals(call.getBoolean("allowed", false));
        getActivity().runOnUiThread(() -> {
            if (allowed) getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    // ---------------- encrypted backup files ----------------
    // "PRBACKUP1" | 16 bytes salt | 8 bytes nonce | chunks of [length][last?][AES-256-GCM data].
    // The chunk number and the "last" mark are authenticated, so a shortened or reordered file is refused.
    private static final byte[] MAGIC = "PRBACKUP1".getBytes(StandardCharsets.US_ASCII);
    private static final int CHUNK = 256 * 1024;

    private static SecretKey backupKey(String password, byte[] salt) throws Exception {
        // HMAC-SHA1 is the only PBKDF2 variant present on every supported Android version (7.0+)
        byte[] k = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(new PBEKeySpec(password.toCharArray(), salt, 400000, 256)).getEncoded();
        return new SecretKeySpec(k, "AES");
    }

    private static Cipher chunkCipher(int mode, SecretKey key, byte[] nonce, int number, boolean last) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(mode, key, new GCMParameterSpec(128, ByteBuffer.allocate(12).put(nonce).putInt(number).array()));
        c.updateAAD(new byte[] { (byte) (last ? 1 : 0) });
        return c;
    }

    private static SecretKey encrypt(InputStream in, OutputStream rawOut, String password) throws Exception {
        byte[] salt = new byte[16], nonce = new byte[8];
        SecureRandom random = new SecureRandom();
        random.nextBytes(salt);
        random.nextBytes(nonce);
        SecretKey key = backupKey(password, salt);
        DataOutputStream out = new DataOutputStream(rawOut);
        out.write(MAGIC);
        out.write(salt);
        out.write(nonce);
        PushbackInputStream src = new PushbackInputStream(in, 1);
        byte[] buf = new byte[CHUNK];
        for (int n = 0; ; n++) {
            int len = 0, r;
            while (len < CHUNK && (r = src.read(buf, len, CHUNK - len)) > 0) len += r;
            int next = src.read();
            boolean last = next < 0;
            if (!last) src.unread(next);
            byte[] data = chunkCipher(Cipher.ENCRYPT_MODE, key, nonce, n, last).doFinal(buf, 0, len);
            out.writeInt(data.length);
            out.writeBoolean(last);
            out.write(data);
            if (last) break;
        }
        out.flush();
        return key;
    }

    private static void decrypt(InputStream rawIn, OutputStream out, String password) throws Exception {
        decrypt(rawIn, out, password, null);
    }

    /** knownKey saves preparing the key a second time when a backup that was just made is checked. */
    private static void decrypt(InputStream rawIn, OutputStream out, String password, SecretKey knownKey) throws Exception {
        DataInputStream in = new DataInputStream(rawIn);
        byte[] magic = new byte[MAGIC.length], salt = new byte[16], nonce = new byte[8];
        in.readFully(magic);
        in.readFully(salt);
        in.readFully(nonce);
        SecretKey key = knownKey != null ? knownKey : backupKey(password, salt);
        for (int n = 0; ; n++) {
            int len = in.readInt();
            boolean last = in.readBoolean();
            if (len < 16 || len > CHUNK + 16) throw new Exception("damaged");
            byte[] data = new byte[len];
            in.readFully(data);
            out.write(chunkCipher(Cipher.DECRYPT_MODE, key, nonce, n, last).doFinal(data));
            if (last) break;
        }
        out.flush();
    }

    private static boolean isEncrypted(File f) {
        byte[] head = new byte[MAGIC.length];
        try (DataInputStream in = new DataInputStream(new FileInputStream(f))) {
            in.readFully(head);
            return Arrays.equals(head, MAGIC);
        } catch (Exception e) {
            return false;
        }
    }

    private File lockedFile() {
        return new File(getContext().getCacheDir(), "restore_candidate.prb");
    }

    @PluginMethod
    public void unlockBackup(PluginCall call) {
        new Thread(() -> {
            JSObject r;
            try (InputStream in = new BufferedInputStream(new FileInputStream(lockedFile())); OutputStream out = new FileOutputStream(candidateFile())) {
                decrypt(in, out, call.getString("password", ""));
                r = validate(candidateFile());
                lockedFile().delete();
            } catch (Exception e) {
                candidateFile().delete();
                r = new JSObject();
                r.put("valid", false);
                r.put("wrongPassword", true);
            }
            call.resolve(r);
        }).start();
    }

}
