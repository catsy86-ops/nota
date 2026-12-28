package pl.kaczy.notki;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * To, co przychodzi z innych aplikacji i ze skrótów na ikonie; odbiera `src/lib/native/openFile.ts`:
 * rysunek (PDF, DXF) do Planów, udostępnione zdjęcia i tekst, nazwa skrótu. Pliki są kopiowane do cache/in/. Przyjmuje
 * tylko `content://` od innych aplikacji — `file://` i własny FileProvider pozwoliłyby obcej aplikacji podsunąć nam nasze
 * prywatne pliki.
 */
@CapacitorPlugin(name = "OpenFile")
public class OpenFilePlugin extends Plugin {

    /** Więcej niż przyjmą Plany (dokładny limit i komunikat są w aplikacji); tu tylko ochrona pamięci telefonu. */
    private static final long MAX_BYTES = 120L * 1024 * 1024;

    /** Znacznik na zamiarze: plik już odebrany. Odtworzona aktywność dostaje ten sam zamiar jeszcze raz. */
    static final String HANDLED = "pl.kaczy.notki.HANDLED";

    /** Jeden wątek i numer: przy dwóch plikach pod rząd liczy się ostatni, a nie ten, który dłużej się kopiował. */
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicInteger newest = new AtomicInteger();

    /** Tyle zdjęć przyjmuje jedno udostępnienie (jak w wersji przeglądarkowej, `shareInbox.ts`). */
    private static final int MAX_SHARED = 30;
    private static final int MAX_TEXT = 20_000;
    static final String SHORTCUT = "pl.kaczy.notki.SHORTCUT";

    private JSObject pending;
    private List<File> pendingFiles = new ArrayList<>();

    /** Kopie osierocone, gdy aplikację zamknięto przed odbiorem. Woła się przed pierwszym zamiarem. */
    @Override
    public void load() {
        File[] left = inbox().listFiles();
        if (left != null) for (File f : left) f.delete();
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
        super.handleOnDestroy();
    }

    private File inbox() {
        return new File(getContext().getCacheDir(), "in");
    }

    /** Most woła to także z zamiarem, który uruchomił aplikację (`BridgeActivity.load`). */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if (intent.getBooleanExtra(HANDLED, false)) return;
        String action = intent.getAction();
        String type = intent.getType() == null ? "" : intent.getType();
        JSObject result = new JSObject();
        List<Uri> uris = new ArrayList<>();
        if (SHORTCUT.equals(action)) {
            // Każda aplikacja może wysłać ten zamiar, więc to tylko nazwa: adres wybiera nasza lista w openFile.ts.
            result.put("shortcut", clip(intent.getStringExtra("name"), 40));
        } else if (Intent.ACTION_VIEW.equals(action)) {
            if (intent.getData() != null) uris.add(intent.getData());
        } else if (Intent.ACTION_SEND.equals(action)) {
            Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) uris.add(one);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            List<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (many != null) for (Uri u : many) if (u != null) uris.add(u);
        } else {
            return;
        }
        boolean shared = type.startsWith("image/") && !type.contains("dxf") || type.startsWith("text/") || Intent.ACTION_SEND_MULTIPLE.equals(action);
        if (shared) {
            result.put("shared", true);
            result.put("title", clip(intent.getStringExtra(Intent.EXTRA_SUBJECT), 200));
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            result.put("text", clip(text == null ? null : text.toString(), MAX_TEXT));
        }
        if (uris.isEmpty() && !shared && !SHORTCUT.equals(action)) return;
        intent.putExtra(HANDLED, true);
        final int turn = newest.incrementAndGet();
        // Kopiowanie poza wątkiem interfejsu: plik może iść z chmury.
        worker.execute(() -> receive(result, uris, turn));
    }

    private static String clip(String s, int max) {
        return s == null ? "" : s.length() > max ? s.substring(0, max) : s;
    }

    /** Kopiuje pliki i odkłada wynik. Pojedynczy zły plik nie przerywa reszty: liczy się jako `skipped`. */
    private void receive(JSObject result, List<Uri> uris, int turn) {
        if (turn != newest.get()) return;
        JSArray files = new JSArray();
        List<File> copies = new ArrayList<>();
        int skipped = Math.max(0, uris.size() - MAX_SHARED);
        String error = null;
        File dir = inbox();
        for (Uri uri : uris.subList(0, Math.min(uris.size(), MAX_SHARED))) {
            File out = new File(dir, UUID.randomUUID().toString());
            try {
                String authority = uri.getAuthority();
                if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || authority == null
                    || authority.substring(authority.lastIndexOf('@') + 1).startsWith(getContext().getPackageName())) {
                    throw new SecurityException("niedozwolony adres pliku");
                }
                if (!dir.isDirectory() && !dir.mkdirs()) throw new java.io.IOException("brak folderu");
                if (!copy(uri, out, turn)) {
                    out.delete();
                    error = "size";
                    skipped++;
                    continue;
                }
                copies.add(out);
                JSObject f = new JSObject();
                f.put("path", out.getAbsolutePath());
                f.put("name", displayName(uri));
                String mime = getContext().getContentResolver().getType(uri);
                f.put("type", mime == null ? "" : mime);
                files.put(f);
            } catch (Exception e) {
                out.delete();
                error = "read";
                skipped++;
            }
        }
        if (turn != newest.get()) {
            for (File f : copies) f.delete();
            return;
        }
        result.put("files", files);
        result.put("skipped", skipped);
        if (copies.isEmpty() && error != null) result.put("error", error);
        synchronized (this) {
            // Nieodebrany poprzednik przepada: liczy się ostatnie udostępnienie.
            for (File f : pendingFiles) f.delete();
            pendingFiles = copies;
            pending = result;
        }
        notifyListeners("file", new JSObject());
    }

    private boolean copy(Uri uri, File out, int turn) throws java.io.IOException {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream os = new FileOutputStream(out)) {
            if (in == null) throw new java.io.IOException("pusty strumień");
            byte[] buf = new byte[64 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                if (turn != newest.get()) return false; // jest już nowszy plik
                total += n;
                if (total > MAX_BYTES) return false;
                os.write(buf, 0, n);
            }
            return true;
        }
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception e) {
            // Bez nazwy: aplikacja nada własną.
        }
        return "";
    }

    /** Oddaje to, co czeka (raz), albo pusty obiekt. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject r;
        synchronized (this) {
            r = pending == null ? new JSObject() : pending;
            pending = null;
            pendingFiles = new ArrayList<>();
        }
        call.resolve(r);
    }

    /** Usuwa odebraną kopię; ścieżka spoza cache/in/ jest pomijana. */
    @PluginMethod
    public void done(PluginCall call) {
        String path = call.getString("path", "");
        File f = new File(inbox(), new File(path).getName());
        if (!path.isEmpty() && f.isFile()) f.delete();
        call.resolve();
    }
}
