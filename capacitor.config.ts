/// <reference types="@capacitor/local-notifications" />
import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Powłoka Androida (F1, ADR-8): ta sama aplikacja z `dist/` w WebView, z alarmami systemowymi.
 * Adres w powłoce to `https://localhost` — inne pochodzenie niż PWA, więc osobna baza danych
 * (dane przenosi kopia zapasowa albo synchronizacja).
 */
/** Wersja do Google Play bez wtyczki Health Connect. Lista zamyka też drogę nowym wtyczkom: pilnuje jej `androidShell.test.ts`. */
const STORE_PLUGINS = ["@capacitor/filesystem", "@capacitor/local-notifications", "@capacitor/share"];

const config: CapacitorConfig = {
  appId: "pl.kaczy.notki",
  appName: "NOTKI",
  webDir: "dist",
  server: { androidScheme: "https", hostname: "localhost" },
  android: { allowMixedContent: false, ...(process.env.NOTKI_STORE === "1" ? { includePlugins: STORE_PLUGINS } : {}) },
  plugins: {
    LocalNotifications: { smallIcon: "ic_stat_notki", iconColor: "#F0B429" },
  },
};

export default config;
