import { dateLocal } from "@/lib/dateFormat";
import { useState } from "react";
import { toast } from "sonner";
import { readUsage, unusedFeatures, usageLabel, usageReportLines, usageRows, USAGE_KEY } from "@/lib/study/usage";
import { shareOrCopy } from "@/lib/shareOrCopy";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Plan Pracy na budowie, B0.1: co w Pracy jest używane, a co nie. Dane tylko z tego telefonu.
 * W0.3 („Praca w pracy”): po tygodniu „Wyślij raport” — do wklejenia w `docs/praca-mapa-funkcji.md`; zera widać osobno.
 */
export function StudyUsageStats() {
  const [map, setMap] = useState(readUsage);
  const rows = usageRows(map);
  const unused = unusedFeatures(map);
  const send = async () => {
    const text = [`Użycie funkcji Pracy (${dateLocal(new Date())}):`, ...usageReportLines(map)].join("\n");
    const outcome = await shareOrCopy({ title: "Użycie funkcji Pracy", text });
    if (outcome === "copied") toast.success("Skopiowano raport użycia");
    else if (outcome === "failed") toast.error("Nie udało się wysłać ani skopiować raportu");
  };
  return (
    <details className={cn(cardVariant("inset"), "px-4 py-3", "disclosure")}>
      <summary className="cursor-pointer text-sm font-semibold coarse:min-h-11">Użycie funkcji Pracy</summary>
      <p className="ui-hint mt-1">Liczone tylko na tym telefonie, bez treści wpisów. Pokazuje, co warto wysunąć, a co schować.</p>
      {rows.length === 0 ? (
        <p className="ui-hint mt-2">Jeszcze nic nie zliczono.</p>
      ) : (
        <>
          <ul className="mt-2 space-y-1 text-sm" data-testid="usage-rows">
            {rows.map((r) => (
              <li key={r.feature} className="flex justify-between gap-3">
                <span>{usageLabel(r.feature)}</span>
                <span className="ui-meta shrink-0">{r.n}× · {dateLocal(new Date(r.last))}{r.idle ? " · nieużywane od 30 dni" : ""}</span>
              </li>
            ))}
          </ul>
          {unused.length > 0 && (
            <p className="ui-hint mt-2" data-testid="usage-unused"><span className="font-semibold">Jeszcze nieużyte:</span> {unused.map(usageLabel).join(", ")}.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="coarse:min-h-11" onClick={send}>Wyślij raport</Button>
            <Button type="button" size="sm" variant="outline" className="coarse:min-h-11" onClick={() => { try { localStorage.removeItem(USAGE_KEY); } catch { /* bez zapisu */ } setMap({}); }}>
              Wyzeruj licznik
            </Button>
          </div>
        </>
      )}
    </details>
  );
}
