package pl.kaczy.notki;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Wtyczki z tego projektu rejestrujemy przed startem mostu.
        registerPlugin(ReliabilityPlugin.class);
        registerPlugin(PrivacyPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
