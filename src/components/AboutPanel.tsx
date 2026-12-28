import { dateTimeLongY } from "@/lib/dateFormat";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APP_VERSION } from "@/content/changelog";
import { applyServiceWorkerUpdate, checkForSwUpdate, getSwInfo, subscribeSwInfo } from "@/lib/registerSW";
import { resetAppFiles } from "@/lib/resetAppFiles";
import { hasUnsavedWork } from "@/lib/saveStatus";
import { fillOffline, offlineAction, offlineLong, useOfflineReady } from "@/lib/offlineReady";

declare const __APP_BUILD__: string | undefined;

/** `__APP_BUILD__` to „<sha> <ISO do minut>” z `vite.config.ts`; w testach i dev go nie ma. */
function formatBuild(raw: string | undefined): string {
  if (!raw) return "wersja deweloperska";
  const [sha, iso] = raw.split(" ");
  const at = iso ? new Date(`${iso}Z`) : null;
  const when = at && !Number.isNaN(at.getTime())
    ? dateTimeLongY(at)
    : "";
  return when ? `${sha}, ${when}` : sha;
}

/**
 * „O aplikacji” (nowy plan 5.7): wersja, build, stan pracy offline i aktualizacja. Ten sam panel
 * w oknie z paska bocznego i w Ustawieniach → Kopia i dane.
 */
export function AboutPanel() {
  const sw = useSyncExternalStore(subscribeSwInfo, getSwInfo, getSwInfo);
  const offline = useOfflineReady();
  const action = offlineAction(offline.state);
  const [checking, setChecking] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const build = formatBuild(typeof __APP_BUILD__ === "string" ? __APP_BUILD__ : undefined);

  async function check() {
    setChecking(true);
    const r = await checkForSwUpdate();
    setChecking(false);
    if (r === "current") toast.success("Masz najnowszą wersję");
    else if (r === "offline") toast.error("Nie udało się sprawdzić — brak połączenia z siecią");
  }

  function refresh() {
    if (!sw.registration) return;
    if (hasUnsavedWork()) { toast("Poczekaj, aż zapisze się ostatnia zmiana", { description: "Wtedy wersja podmieni się bez utraty tekstu." }); return; }
    applyServiceWorkerUpdate(sw.registration);
  }

  // S6.2: wyłącznik awaryjny — gdy po wdrożeniu aplikacja działa źle. Dwa kroki zamiast okna przeglądarki.
  async function reinstall() {
    if (!navigator.onLine) { toast.error("Potrzebny internet — pliki aplikacji pobiorą się od nowa"); return; }
    if (hasUnsavedWork()) { toast("Poczekaj, aż zapisze się ostatnia zmiana"); return; }
    await resetAppFiles();
    location.reload();
  }

  return (
    <div className="space-y-2 text-sm" data-testid="about-panel">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Wersja</dt>
        <dd className="font-mono tabular-nums">{APP_VERSION}</dd>
        <dt className="text-muted-foreground">Build</dt>
        <dd className="font-mono text-xs tabular-nums break-all" data-testid="about-build">{build}</dd>
      </dl>
      {/* Postęp zmienia się co sekundę: czytnik ekranu ogłasza dopiero wynik. */}
      <p className="ui-hint" role="status" aria-live={offline.state.kind === "downloading" ? "off" : "polite"} data-testid="about-offline" data-state={offline.state.kind}>{offlineLong(offline.state)}</p>
      {action && (
        <Button size="sm" onClick={() => void fillOffline()} disabled={offline.filling} className="coarse:h-11" data-testid="about-offline-fill">
          {offline.filling ? "Pobieram…" : action}
        </Button>
      )}
      {sw.state === "update" && <p className="ui-hint" role="status" data-testid="about-sw">Nowa wersja gotowa.</p>}
      {sw.state === "update" ? (
        <Button size="sm" onClick={refresh} className="coarse:h-11">Odśwież do nowej wersji</Button>
      ) : sw.state !== "off" ? (
        <Button size="sm" variant="outline" onClick={() => void check()} disabled={checking} className="coarse:h-11">
          {checking ? "Sprawdzanie…" : "Sprawdź aktualizację"}
        </Button>
      ) : null}
      {sw.state !== "off" && (
        <div className="space-y-1 pt-1">
          {confirmReset && (
            <p className="ui-hint" role="status">
              Aplikacja wczyta się od nowa z sieci. Notatki, ustawienia i kopie zostają na tym urządzeniu.
            </p>
          )}
          {/* Długi napis zawija się: przy `whitespace-nowrap` wystawał poza ustawienia na 390 px (poziomy pasek). */}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={confirmReset ? "default" : "ghost"} onClick={() => (confirmReset ? void reinstall() : setConfirmReset(true))} className="h-auto min-h-9 whitespace-normal py-1.5 text-left coarse:min-h-11" data-testid="about-reinstall">
              {confirmReset ? "Pobierz od nowa" : "Aplikacja działa źle? Pobierz pliki od nowa"}
            </Button>
            {confirmReset && <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)} className="coarse:h-11">Anuluj</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
