import { useEffect, useState } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isStoreBuild } from "@/lib/native/platform";
import { reliabilityChecks, vendorHint, type ReliabilityStatus, type ReliabilityTarget } from "@/lib/reminders/reliability";

/** Bez uprawnienia do bezpośredniej prośby (wersja z Google Play) przycisk otwiera listę wszystkich aplikacji. */
const STORE_BATTERY_HINT = " Na liście wybierz „Wszystkie aplikacje”, potem NOTKI i „Nie optymalizuj”.";

const load = () => import("@/lib/reminders/reliabilityNative");

/**
 * A2 planu powiadomień: „Niezawodność” w sekcji alarmów telefonu. Trzy ustawienia telefonu, od których zależy, czy
 * alarm przyjdzie przy zamkniętej aplikacji, z przyciskiem do właściwego ekranu systemu, i wskazówka producenta
 * (Xiaomi, Samsung…), którego usypiania aplikacji nie widać przez API. Stan odświeża się po powrocie z ustawień.
 */
export function AlarmReliability() {
  const [status, setStatus] = useState<ReliabilityStatus | null>(null);

  useEffect(() => {
    let live = true;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void load().then((m) => m.readReliability()).then((s) => { if (live) setStatus(s); }, () => { /* starsze APK bez wtyczki — bez sekcji */ });
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  if (!status) return null;
  const open = (target: ReliabilityTarget) => {
    void load().then((m) => m.openReliability(target)).catch(() => toast.error("Nie udało się otworzyć ustawień telefonu."));
  };
  const checks = reliabilityChecks(status);
  const vendor = vendorHint(status.manufacturer);
  const allOk = checks.every((c) => c.ok);

  return (
    <div className="space-y-2" data-testid="alarm-reliability">
      <p className="ui-hint">{allOk ? "Niezawodność: telefon nie blokuje alarmów." : "Niezawodność: telefon może zatrzymać alarmy."}</p>
      <ul className="space-y-2">
        {checks.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start gap-x-2 gap-y-1">
            {c.ok
              ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success-ink" aria-hidden />
              : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden />}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {c.label}<span className="sr-only">{c.ok ? ": w porządku" : ": do poprawy"}</span>
              </p>
              <p className="ui-meta">{c.hint}{c.id === "battery" && !c.ok && isStoreBuild() ? STORE_BATTERY_HINT : ""}</p>
            </div>
            {!c.ok && (
              <Button type="button" size="sm" variant="outline" className="pressable" onClick={() => open(c.id)}>{c.action}</Button>
            )}
          </li>
        ))}
      </ul>
      {vendor && (
        <div className="flex flex-wrap items-start gap-2 text-xs text-muted-foreground">
          <p className="min-w-0 flex-1"><span className="font-medium text-foreground">{vendor.name}:</span> {vendor.hint}</p>
          <Button type="button" size="sm" variant="ghost" className="pressable" onClick={() => open("app")}>Ustawienia aplikacji</Button>
        </div>
      )}
    </div>
  );
}
