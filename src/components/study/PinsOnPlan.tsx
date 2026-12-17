import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { closeJournalSheet } from "@/lib/study/entrySheet";
import { MARK_PARAM, pinsForEntry } from "@/lib/plans/pinIndex";
import { PLAN_PARAM } from "@/lib/plans/planParam";

/**
 * „Pokaż na planie” w arkuszu wpisu (plan końcowy P5): wpis wskazany przez pinezkę na planie otwiera tę analizę
 * z zaznaczoną pinezką. Przejście przez historię przeglądarki (`pushState` + `popstate`) — arkusz bywa poza routerem.
 */
export function PinsOnPlan({ entryId }: { entryId: string }) {
  const pins = pinsForEntry(entryId);
  if (pins.length === 0) return null;
  const { pid, markId } = pins[0];
  const show = () => {
    closeJournalSheet();
    window.history.pushState(null, "", `/praca?${PLAN_PARAM}=${encodeURIComponent(pid)}&${MARK_PARAM}=${encodeURIComponent(markId)}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  return (
    <Button type="button" variant="outline" size="sm" onClick={show} className="pressable gap-1.5 coarse:h-11" data-testid="entry-show-on-plan">
      <MapPin className="size-4" aria-hidden />Pokaż na planie{pins.length > 1 ? ` (${pins.length})` : ""}
    </Button>
  );
}
