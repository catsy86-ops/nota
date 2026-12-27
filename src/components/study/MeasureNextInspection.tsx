import { useState } from "react";
import { CalendarPlus, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { dayKeyDmy } from "@/lib/dateFormat";
import { haptic } from "@/lib/haptics";
import { toast } from "@/lib/notify";
import { closesInspection, INSPECTION_YEARS, planInspection, plannedInspection, suggestedInspection } from "@/lib/study/inspection";
import { isMeasureDay } from "@/lib/study/measure";
import { SERVICE_MAX } from "@/lib/study/service";
import type { SiteInfo } from "@/lib/study/sites";
import { setSiteService } from "@/lib/study/store";
import { toastWithUndo } from "@/lib/undoToast";

/**
 * Po podpisaniu protokołu pomiarów: termin następnego przeglądu (trafia do „Serwis i gwarancja” dopiero po stuknięciu)
 * i nowy protokół z tych samych obwodów. `base` = dzień pomiarów (`inspectionBase`).
 */
export function MeasureNextInspection({ site, base, onNewProtocol }: { site: SiteInfo; base: string; onNewProtocol: () => void }) {
  const calls = site.service ?? [];
  const planned = plannedInspection(calls, base);
  const suggested = suggestedInspection(base);
  /** Dzień wybrany w polu, jeszcze niezapisany. */
  const [draft, setDraft] = useState<string | null>(null);
  const day = draft ?? planned?.due ?? suggested;
  const wrong = !isMeasureDay(day) ? "Wpisz pełną datę" : day <= base ? "Wybierz dzień po pomiarach" : null;

  function save() {
    const after = planInspection(calls, base, day, Date.now());
    if (!after) {
      toast.error(`Na budowie jest już ${SERVICE_MAX} zgłoszeń serwisu`, { description: "Usuń niepotrzebne zgłoszenie w „Serwis i gwarancja”, żeby dodać przegląd." });
      return;
    }
    setSiteService(site.id, after, calls);
    setDraft(null);
    haptic("success");
    toastWithUndo(`${planned ? "Zmieniono termin przeglądu" : "Dodano przegląd"}: ${dayKeyDmy(day)}`, () => setSiteService(site.id, calls, after),
      { description: closesInspection(calls, base) ? "Poprzedni przegląd oznaczono jako załatwiony w „Serwis i gwarancja”." : "Termin jest w „Serwis i gwarancja”." });
  }

  return (
    <div role="group" aria-label="Następny przegląd" className="space-y-3 border-t border-border pt-3" data-testid="next-inspection">
      <div>
        <p className="ui-label">Następny przegląd</p>
        <p className="text-sm text-muted-foreground" data-testid="next-inspection-state">
          {planned ? <>Zaplanowany na <span className="font-mono tabular-nums text-foreground">{dayKeyDmy(planned.due!)}</span></> : "Jeszcze niezaplanowany"}
        </p>
      </div>
      <Field label="Termin przeglądu" error={draft !== null ? wrong : null}
        hint={`Kontrola co najmniej raz na ${INSPECTION_YEARS} lat: art. 62 ust. 1 pkt 2 Prawa budowlanego. ${INSPECTION_YEARS} lat od tych pomiarów mija ${dayKeyDmy(suggested)}.`}>
        {(p) => (
          <div className="flex flex-wrap gap-2">
            <Input {...p} type="date" min={base} max="2100-12-31" value={day} onChange={(e) => setDraft(e.currentTarget.value)} className="min-w-44 flex-1 coarse:h-11" />
            {(!planned || day !== planned.due) && (
              <Button type="button" variant="outline" onClick={save} disabled={wrong !== null} className="grow coarse:h-11 sm:grow-0">
                <CalendarPlus className="size-4" aria-hidden />{planned ? "Zmień termin" : "Dodaj przegląd"}
              </Button>
            )}
          </div>
        )}
      </Field>
      <Button type="button" variant="outline" onClick={onNewProtocol} className="h-auto min-h-10 w-full whitespace-normal py-2 coarse:min-h-11">
        <FilePlus2 className="size-4" aria-hidden />Zrób nowy protokół z tych samych obwodów
      </Button>
    </div>
  );
}
