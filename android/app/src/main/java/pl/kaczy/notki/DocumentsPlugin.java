package pl.kaczy.notki;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

/**
 * To, czego WebView nie robi sam: systemowe drukowanie (z „Zapisz jako PDF”) zamiast `window.print()` i otwarcie pliku
 * w innej aplikacji zamiast nowej karty. Woła to `src/lib/native/fileShare.ts`.
 */
@CapacitorPlugin(name = "Documents")
public class DocumentsPlugin extends Plugin {

    /** Drukuje bieżącą stronę (style `@media print`). Odpowiedź przychodzi po zamknięciu okna drukowania. */
    @PluginMethod
    public void print(PluginCall call) {
        String name = call.getString("name", "NOTKI");
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                PrintDocumentAdapter page = getBridge().getWebView().createPrintDocumentAdapter(name);
                PrintAttributes a4 = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
                manager.print(name, new Finishing(page, call::resolve), a4);
            } catch (Exception e) {
                call.reject("drukowanie niedostępne", e);
            }
        });
    }

    /** Otwiera plik z cache/out/ do odczytu. Inne ścieżki i typy odrzuca. */
    @PluginMethod
    public void open(PluginCall call) {
        String type = call.getString("type", "");
        String path = Uri.parse(call.getString("uri", "")).getPath();
        try {
            if (path == null || !(type.equals("application/pdf") || type.matches("image/(png|jpeg|gif|webp|avif|bmp)"))) {
                throw new SecurityException("niedozwolony plik");
            }
            File out = new File(getContext().getCacheDir(), "out").getCanonicalFile();
            File file = new File(path).getCanonicalFile();
            if (!file.getPath().startsWith(out.getPath() + File.separator) || !file.isFile()) {
                throw new SecurityException("niedozwolona ścieżka");
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(view, null);
            // Sami też otwieramy PDF (Plany), ale tu chodzi o podgląd w innej aplikacji.
            chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new ComponentName[] { getActivity().getComponentName() });
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("nie udało się otworzyć pliku", e);
        }
    }

    /** Adapter strony, który dodatkowo mówi, kiedy okno drukowania się zamknęło. */
    private static final class Finishing extends PrintDocumentAdapter {

        private final PrintDocumentAdapter page;
        private final Runnable done;

        Finishing(PrintDocumentAdapter page, Runnable done) {
            this.page = page;
            this.done = done;
        }

        @Override
        public void onStart() {
            page.onStart();
        }

        @Override
        public void onLayout(PrintAttributes from, PrintAttributes to, CancellationSignal cancel, LayoutResultCallback result, Bundle extras) {
            page.onLayout(from, to, cancel, result, extras);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor target, CancellationSignal cancel, WriteResultCallback result) {
            page.onWrite(pages, target, cancel, result);
        }

        @Override
        public void onFinish() {
            page.onFinish();
            done.run();
        }
    }
}
