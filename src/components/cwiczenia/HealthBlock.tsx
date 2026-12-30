import { useCallback, useEffect, useState } from "react";
import { HeartPulse } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { localDayKey } from "@/lib/dayDone";
import { isNativeShell, isStoreBuild } from "@/lib/native/platform";
import { healthAccess, openHealthSettings, readHealthDays, requestHealthAccess, type HealthAccess } from "@/lib/health/connect";
import { recentSummary, type HealthState } from "@/lib/health/model";
import { clearHealth, getHealth, saveHealthDays } from "@/lib/health/store";

const num = (n: number) => n.toLocaleString("pl-PL");

/**
 * C5.1: „Kroki i tętno” w zakładce Trening — tylko w APK spoza sklepu (wersja z Google Play nie ma wtyczki ani zgód zdrowotnych). Dane z Health Connect zostają na tym telefonie
 * (klucz wrażliwy, poza kopią i synchronizacją); odczyt dopiero po stuknięciu „Połącz”, potem przy otwarciu karty.
 */
export function HealthBlock() {
  if (!isNativeShell() || isStoreBuild()) return null;
  return <HealthCard />;
}

function HealthCard() {
  const [access, setAccess] = useState<HealthAccess | "checking">("checking");
  const [state, setState] = useState<HealthState>(() => getHealth());
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      setState(saveHealthDays(await readHealthDays()));
    } catch {
      toast.error("Nie udało się odczytać z Health Connect", { description: "Spróbuj ponownie za chwilę." });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void healthAccess().then((a) => {
      if (!alive) return;
      setAccess(a);
      if (a === "granted") void refresh();
    });
    return () => { alive = false; };
  }, [refresh]);

  const connect = async () => {
    const a = await requestHealthAccess();
    setAccess(a);
    if (a === "granted") await refresh();
    else if (a === "denied") toast("Bez zgody nic nie odczytamy", { description: "Możesz ją dać później w tym samym miejscu." });
  };

  const forget = () => {
    clearHealth();
    setState(getHealth());
    toast.success("Usunięto dane zdrowotne z tego telefonu");
  };

  const week = recentSummary(state, localDayKey());
  const today = state.days.find((d) => d.day === localDayKey());

  return (
    <div data-testid="health-block">
      <h3 className="section-caps flex items-center gap-1.5"><HeartPulse className="size-3.5" aria-hidden />Kroki i tętno</h3>
      {access === "checking" && <p className="ui-hint mt-1">Sprawdzam Health Connect…</p>}
      {access === "unavailable" && (
        <p className="ui-hint mt-1">Na tym telefonie nie ma Health Connect. Zainstaluj „Health Connect” z Google Play, a potem wróć tutaj.</p>
      )}
      {access === "error" && (
        <p className="ui-hint mt-1">Nie udało się sprawdzić Health Connect. Spróbuj ponownie za chwilę.</p>
      )}
      {access === "denied" && (
        <div className="mt-1 space-y-2">
          <p className="text-sm text-muted-foreground">Pokażemy kroki i średnie tętno z Health Connect. Dane zostają tylko na tym telefonie: nie trafiają do kopii, synchronizacji ani na serwer.</p>
          <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => void connect()}>Połącz z Health Connect</Button>
        </div>
      )}
      {access !== "granted" && access !== "checking" && state.days.length > 0 && (
        <div className="mt-2">
          <p className="ui-hint">Na tym telefonie zostały zapisane dane z Health Connect ({state.days.length} {state.days.length === 1 ? "dzień" : "dni"}).</p>
          <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={forget}>Zapomnij dane</Button>
        </div>
      )}
      {access === "granted" && (
        <div className="mt-1 space-y-2">
          <p className="text-sm" data-testid="health-summary">
            <span className="font-semibold tabular-nums">{today?.steps !== undefined ? num(today.steps) : "—"}</span> kroków dziś
            {week.avgSteps !== null && <span className="text-muted-foreground"> · średnio {num(week.avgSteps)} dziennie z {week.stepDays} {week.stepDays === 1 ? "dnia" : "dni"}</span>}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="health-hr">
            {week.avgHr !== null ? <>Średnie tętno z 7 dni: <span className="font-semibold tabular-nums text-foreground">{week.avgHr}</span> uderzeń/min</> : "Brak odczytów tętna z ostatnich 7 dni."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" className="coarse:h-11" disabled={busy} onClick={() => void refresh()}>{busy ? "Odczytuję…" : "Odśwież"}</Button>
            <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={() => void openHealthSettings()}>Zgody w Health Connect</Button>
            <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={forget}>Zapomnij dane</Button>
          </div>
        </div>
      )}
    </div>
  );
}
