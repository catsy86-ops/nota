package pl.kaczy.notki;

import android.content.ContentResolver;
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
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Plik rysunku (PDF, DXF) otwarty albo udostępniony z innej aplikacji: kopia do cache/in/, a odbiera ją
 * `src/lib/native/openFile.ts`. Przyjmuje tylko `content://` od innych aplikacji — `file://` i własny FileProvider
 * pozwoliłyby obcej aplikacji podsunąć nam nasze prywatne pliki.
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

    private JSObject pending;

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
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) uri = intent.getData();
        else if (Intent.ACTION_SEND.equals(intent.getAction())) uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null) return;
        intent.putExtra(HANDLED, true);
        final Uri source = uri;
        final int turn = newest.incrementAndGet();
        // Kopiowanie poza wątkiem interfejsu: plik może iść z chmury.
        worker.execute(() -> receive(source, turn));
    }

    private void receive(Uri uri, int turn) {
        if (turn != newest.get()) return;
        JSObject result = new JSObject();
        File dir = inbox();
        File out = new File(dir, UUID.randomUUID().toString());
        try {
            String authority = uri.getAuthority();
            if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || authority == null
                || authority.substring(authority.lastIndexOf('@') + 1).startsWith(getContext().getPackageName())) {
                throw new SecurityException("niedozwolony adres pliku");
            }
            if (!dir.isDirectory() && !dir.mkdirs()) throw new java.io.IOException("brak folderu");
            boolean fits = copy(uri, out, turn);
            if (fits) {
                result.put("path", out.getAbsolutePath());
                result.put("name", displayName(uri));
            } else {
                out.delete();
                result.put("error", "size");
            }
        } catch (Exception e) {
            out.delete();
            result.put("error", "read");
        }
        if (turn != newest.get()) {
            out.delete();
            return;
        }
        synchronized (this) {
            if (pending != null && pending.has("path")) new File(pending.getString("path")).delete();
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

    /** Oddaje czekający plik (raz) albo pusty obiekt. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject r;
        synchronized (this) {
            r = pending == null ? new JSObject() : pending;
            pending = null;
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
