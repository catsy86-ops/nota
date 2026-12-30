import { useState, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APP_VERSION } from "@/content/changelog";
import { setAutoUpdate, useAutoUpdate } from "@/lib/autoUpdate";
import { useNewApk } from "@/lib/native/apkNews";
import { isPackagedApp, isStoreBuild } from "@/lib/native/platform";
import { getSwInfo, refreshToLatest, subscribeSwInfo } from "@/lib/registerSW";
import { Section, ToggleRow } from "./SettingsShared";

/**
 * Ustawienia → Ogólne → „Aktualizacje”: „Sprawdź aktualizacje” (sprawdza i od razu instaluje nową wersję) i przełącznik
 * auto-aktualizacji (`lib/autoUpdate.ts`). W aplikacji z pliku (Android, komputer) pyta o nowe wydanie (`lib/native/apkUpdate.ts`); wersję z Google Play aktualizuje sklep.
 */
export function UpdateSettings() {
  const sw = useSyncExternalStore(subscribeSwInfo, getSwInfo, getSwInfo);
  const auto = useAutoUpdate();
  const native = isPackagedApp();
  const newApk = useNewApk();
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setBusy(true);
    const r = await refreshToLatest();
    setBusy(false);
    if (r === "current") toast.success("Masz najnowszą wersję", { description: `Wersja ${APP_VERSION}.` });
    else if (r === "offline") toast.error("Nie udało się sprawdzić — brak połączenia z siecią");
    else if (r === "unsaved") toast("Nowa wersja czeka na zapis ostatniej zmiany", { description: "Spróbuj za chwilę — wtedy podmieni się bez utraty tekstu." });
    else if (r === "applying") toast("Instaluję nową wersję…", { description: "Aplikacja za moment się odświeży." });
  }

  async function checkNative() {
    setBusy(true);
    const { checkApk, tellNewApk } = await import("@/lib/native/apkUpdate");
    const r = await checkApk().finally(() => setBusy(false));
    if (r === "current") toast.success("Masz najnowszą wersję", { description: `Wersja ${APP_VERSION}.` });
    else if (r === "offline") toast.error("Nie udało się sprawdzić", { description: "Sprawdź połączenie z internetem i spróbuj ponownie." });
    else tellNewApk(r.newer);
  }

  if (isStoreBuild()) {
    return (
      <Section title="Aktualizacje">
        <p className="ui-hint">Nowe wersje instaluje Google Play. Masz wersję {APP_VERSION}.</p>
      </Section>
    );
  }

  return (
    <div className="space-y-4">
      <Section title="Aktualizacje">
        {newApk && (
          <div className="mb-3 flex flex-wrap items-center gap-3" data-testid="apk-new">
            <p className="min-w-0 flex-1 text-sm">Jest nowa wersja {newApk}. Pobierz plik i zainstaluj, dane zostają.</p>
            <Button size="sm" className="coarse:h-11" onClick={() => void import("@/lib/native/apkUpdate").then((m) => m.downloadApk())}>Pobierz</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {native ? (
            <>
              <Button size="sm" variant={newApk ? "outline" : "default"} onClick={() => void checkNative()} disabled={busy} className="gap-1.5 coarse:h-11">
                <RefreshCw className={busy ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden />
                {busy ? "Sprawdzanie…" : "Sprawdź aktualizacje"}
              </Button>
              <span className="ui-meta">Wersja {APP_VERSION}</span>
            </>
          ) : sw.state === "off" ? (
            <>
              <p className="ui-hint">W trybie deweloperskim pliki są zawsze świeże.</p>
              <span className="ui-meta">Wersja {APP_VERSION}</span>
            </>
          ) : (
            <>
              <Button size="sm" onClick={() => void refresh()} disabled={busy} className="gap-1.5 coarse:h-11" data-testid="settings-refresh-update">
                <RefreshCw className={busy ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden />
                {busy ? "Sprawdzanie…" : sw.state === "update" ? "Zainstaluj nową wersję" : "Sprawdź aktualizacje"}
              </Button>
              <span className="ui-meta">Wersja {APP_VERSION}{sw.state === "update" ? " · nowa czeka" : ""}</span>
            </>
          )}
        </div>
      </Section>
      {native && <ToggleRow
        label="Sprawdzaj nową wersję raz dziennie"
        desc="Aplikacja pyta GitHuba tylko o numer najnowszego wydania. Gdy jest nowsze, zobaczysz dymek z przyciskiem „Pobierz”."
        checked={auto}
        onCheck={setAutoUpdate}
      />}
      {/* Bez workera (APK, komputer, tryb deweloperski) nie ma czego instalować w tle — przełącznik nic by nie zmieniał. */}
      {sw.state !== "off" && <ToggleRow
        label="Aktualizuj automatycznie"
        desc="Nowa wersja instaluje się sama, gdy wyjdziesz z aplikacji albo przez minutę nic nie robisz — nigdy w trakcie pisania. Wyłączone: tylko dymek i przycisk wyżej."
        checked={auto}
        onCheck={setAutoUpdate}
      />}
    </div>
  );
}
