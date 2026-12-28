import { isNativeShell } from "./platform";
import { logDiag } from "@/lib/diagnostics";

interface PrivacyPlugin {
  secure(options: { on: boolean }): Promise<void>;
}

let plugin: Promise<{ api: PrivacyPlugin }> | null = null;
/** W obiekcie, bo zwrócona wprost wtyczka Capacitora udaje obietnicę (`then`) i `await` by na niej utknął. */
const load = () => (plugin ??= import("@capacitor/core").then((m) => ({ api: m.registerPlugin<PrivacyPlugin>("Privacy") })));

/**
 * APK: pusty podgląd na liście ostatnich aplikacji i blokada zrzutów ekranu (`PrivacyPlugin.java`). W przeglądarce nic
 * nie robi. Starszy APK bez wtyczki: zostaje rozmycie z CSS.
 */
export function setScreenSecure(on: boolean): void {
  if (!isNativeShell()) return;
  void load().then(({ api }) => api.secure({ on })).catch((e) => {
    plugin = null; // następna próba od zera, nie z zapamiętanym błędem
    logDiag("warn", "vault", "zasłona ekranu niedostępna", e);
  });
}
