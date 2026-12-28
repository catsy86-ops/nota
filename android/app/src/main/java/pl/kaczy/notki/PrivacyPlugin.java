package pl.kaczy.notki;

import android.view.Window;
import android.view.WindowManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Zasłona ekranu przy odblokowanym skarbcu: `FLAG_SECURE` daje pusty podgląd na liście ostatnich aplikacji i blokuje
 * zrzuty ekranu oraz nagrywanie. Kiedy włączyć, decyduje `src/lib/vaultAutoLock.ts`.
 */
@CapacitorPlugin(name = "Privacy")
public class PrivacyPlugin extends Plugin {

    @PluginMethod
    public void secure(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        // Flagi okna wolno zmieniać tylko w wątku interfejsu.
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }
}
