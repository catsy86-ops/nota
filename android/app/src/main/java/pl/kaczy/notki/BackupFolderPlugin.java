package pl.kaczy.notki;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Zapis kopii w telefonie: „Zapisz jako” i codzienna kopia do folderu wybranego przez użytkownika (Storage Access Framework, bez uprawnień do plików). Pliki przeżywają
 * odinstalowanie aplikacji, zgoda na folder nie. Woła to `src/lib/native/backupFolder.ts`.
 */
@CapacitorPlugin(name = "BackupFolder")
public class BackupFolderPlugin extends Plugin {

    private static final String PREFS = "backup_folder";
    private static final String TREE = "tree";
    /** Pliki zapisane przez tę instalację. Tylko te wolno usuwać: starsze mogą być jedyną kopią sprzed odinstalowania. */
    private static final String OWN = "own";
    static final int KEEP_DAYS = 7;
    /** `notki-kopia-RRRR-MM-DD-GGMM…json` */
    private static final String NAME = "notki-kopia-\\d{4}-\\d{2}-\\d{2}-\\d{4}(-szyfrowana)?\\.json";
    private static final int DAY_FROM = "notki-kopia-".length();
    private static final int GRANT = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
        super.handleOnDestroy();
    }

    /** Które pliki (od najstarszego) usunąć: z każdego dnia zostaje ostatni, a dni najwyżej `keepDays`. */
    static List<Integer> expired(List<String> names, int keepDays) {
        List<Integer> out = new ArrayList<>();
        Set<String> days = new HashSet<>();
        for (int i = names.size() - 1; i >= 0; i--) {
            String day = names.get(i).substring(DAY_FROM, DAY_FROM + 10);
            if (days.contains(day) || days.size() >= keepDays) out.add(i);
            else days.add(day);
        }
        return out;
    }

    static boolean validName(String name) {
        return name != null && name.matches(NAME);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private Uri tree() {
        String s = prefs().getString(TREE, null);
        return s == null ? null : Uri.parse(s);
    }

    private static Uri folder(Uri tree) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
    }

    /** Nazwa folderu albo `null`, gdy go nie ma lub telefon cofnął zgodę. */
    private String folderName(Uri tree) {
        boolean granted = false;
        for (UriPermission p : resolver().getPersistedUriPermissions()) {
            if (p.getUri().equals(tree) && p.isWritePermission() && p.isReadPermission()) granted = true;
        }
        if (!granted) return null;
        try (Cursor c = resolver().query(folder(tree), new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getString(0) : null;
        } catch (Exception e) {
            return null;
        }
    }

    private JSObject state() {
        Uri tree = tree();
        String name = tree == null ? null : folderName(tree);
        JSObject r = new JSObject();
        r.put("chosen", tree != null);
        r.put("ready", name != null);
        r.put("name", name == null ? "" : name);
        return r;
    }

    @PluginMethod
    public void status(PluginCall call) {
        worker.execute(() -> call.resolve(state()));
    }

    /** Systemowy wybór folderu; zaczyna od Dokumentów. Anulowanie oddaje dotychczasowy stan. */
    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
            .addFlags(GRANT | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            .putExtra(DocumentsContract.EXTRA_INITIAL_URI,
                DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents"));
        try {
            startActivityForResult(call, intent, "picked");
        } catch (ActivityNotFoundException e) {
            call.reject("brak wyboru folderu", e);
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri chosen = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        worker.execute(() -> {
            try {
                if (chosen != null) {
                    Uri before = tree();
                    resolver().takePersistableUriPermission(chosen, GRANT);
                    if (!chosen.equals(before)) {
                        prefs().edit().putString(TREE, chosen.toString()).remove(OWN).commit();
                        release(before);
                    }
                }
                call.resolve(state());
            } catch (Exception e) {
                call.reject("nie udało się zapamiętać folderu", e);
            }
        });
    }

    /** Zapomina folder. Zapisane pliki zostają. */
    @PluginMethod
    public void forget(PluginCall call) {
        worker.execute(() -> {
            Uri before = tree();
            prefs().edit().clear().commit();
            release(before);
            call.resolve();
        });
    }

    private void release(Uri tree) {
        if (tree == null) return;
        try {
            resolver().releasePersistableUriPermission(tree, GRANT);
        } catch (SecurityException e) {
            // Zgody już nie było.
        }
    }

    /**
     * Kopiuje gotowy plik z cache/out/ do folderu, czyta go z powrotem i porównuje. Dopiero wtedy znikają najstarsze własne
     * kopie; nieudany zapis usuwa tylko swój plik.
     */
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String path = Uri.parse(call.getString("uri", "")).getPath();
        worker.execute(() -> {
            Uri made = null;
            try {
                Uri tree = tree();
                if (tree == null || folderName(tree) == null) throw new SecurityException("brak dostępu do folderu");
                if (!validName(name)) throw new SecurityException("niedozwolona nazwa");
                File file = cached(path);
                made = DocumentsContract.createDocument(resolver(), folder(tree), "application/json", name);
                if (made == null) throw new IOException("nie powstał plik");
                copy(file, made);
            } catch (Exception e) {
                if (made != null) remove(made);
                call.reject("nie udało się zapisać kopii", e);
                return;
            }
            prune(made, name);
            call.resolve();
        });
    }

    /** „Zapisz jako”: użytkownik wybiera miejsce i nazwę pliku. Oddaje `saved: false`, gdy zrezygnował. */
    @PluginMethod
    public void saveAs(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "notki"));
        try {
            startActivityForResult(call, intent, "placed");
        } catch (ActivityNotFoundException e) {
            call.reject("brak okna zapisu", e);
        }
    }

    @ActivityCallback
    private void placed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri made = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        worker.execute(() -> {
            try {
                if (made != null) copy(cached(Uri.parse(call.getString("uri", "")).getPath()), made);
                call.resolve(new JSObject().put("saved", made != null));
            } catch (Exception e) {
                remove(made);
                call.reject("nie udało się zapisać pliku", e);
            }
        });
    }

    /** Plik z cache/out/; inne ścieżki odrzuca. */
    private File cached(String path) throws IOException {
        if (path == null) throw new SecurityException("brak ścieżki");
        File out = new File(getContext().getCacheDir(), "out").getCanonicalFile();
        File file = new File(path).getCanonicalFile();
        if (!file.getPath().startsWith(out.getPath() + File.separator) || !file.isFile()) throw new SecurityException("niedozwolona ścieżka");
        return file;
    }

    /** Kopiuje i czyta z powrotem: kopia, której nie da się odczytać, nie może uchodzić za zapisaną. */
    private void copy(File file, Uri to) throws Exception {
        byte[] written;
        try (InputStream in = new FileInputStream(file); OutputStream os = resolver().openOutputStream(to, "w")) {
            if (os == null) throw new IOException("brak strumienia");
            written = pump(in, os);
        }
        try (InputStream in = resolver().openInputStream(to)) {
            if (in == null || !MessageDigest.isEqual(written, pump(in, null))) throw new IOException("plik różni się od kopii");
        }
    }

    private static byte[] pump(InputStream in, OutputStream os) throws Exception {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) {
            sha.update(buf, 0, n);
            if (os != null) os.write(buf, 0, n);
        }
        return sha.digest();
    }

    private void remove(Uri doc) {
        try {
            DocumentsContract.deleteDocument(resolver(), doc);
        } catch (Exception e) {
            // Użytkownik mógł go już usunąć albo przenieść.
        }
    }

    /** Dopisuje nową kopię do listy własnych i usuwa te, które wypadły. Błąd tutaj nie psuje zapisanej kopii. */
    private void prune(Uri made, String name) {
        try {
            JSONArray own = new JSONArray(prefs().getString(OWN, "[]"));
            own.put(new JSONObject().put("uri", made.toString()).put("name", name));
            List<String> names = new ArrayList<>();
            for (int i = 0; i < own.length(); i++) names.add(own.getJSONObject(i).getString("name"));
            Set<Integer> old = new HashSet<>(expired(names, KEEP_DAYS));
            JSONArray left = new JSONArray();
            for (int i = 0; i < own.length(); i++) if (!old.contains(i)) left.put(own.getJSONObject(i));
            // Najpierw lista, potem usuwanie: przerwane zostawi najwyżej nadmiarowy plik.
            prefs().edit().putString(OWN, left.toString()).commit();
            for (int i : old) remove(Uri.parse(own.getJSONObject(i).getString("uri")));
        } catch (Exception e) {
            com.getcapacitor.Logger.warn("BackupFolder", "lista kopii: " + e.getMessage());
        }
    }
}
