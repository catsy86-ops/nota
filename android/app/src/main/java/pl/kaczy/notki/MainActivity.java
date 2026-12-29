package pl.kaczy.notki;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Wtyczki z tego projektu rejestrujemy przed startem mostu.
        registerPlugin(ReliabilityPlugin.class);
        registerPlugin(PrivacyPlugin.class);
        registerPlugin(OpenFilePlugin.class);
        registerPlugin(DocumentsPlugin.class);
        registerPlugin(BackupFolderPlugin.class);
        // Odtworzona po zamknięciu przez system: zamiar jest stary, jego plik był już otwarty.
        if (savedInstanceState != null && getIntent() != null) getIntent().putExtra(OpenFilePlugin.HANDLED, true);
        super.onCreate(savedInstanceState);
    }
}
