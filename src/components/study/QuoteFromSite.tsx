import { useMemo } from "react";
import { toast } from "sonner";
import { BadgePlus, Cable, Hammer, Package2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { pluralPl } from "@/lib/plural";
import { toastWithUndo } from "@/lib/undoToast";
import { useSiteBilling } from "@/lib/study/billingStore";
import { siteExtraWorks } from "@/lib/study/extraWorks";
import { newQuoteItemId, QUOTE_ITEMS_MAX, type Job } from "@/lib/study/jobs";
import { removeQuoteItem, saveQuoteItem, undoableQuoteChange } from "@/lib/study/jobsStore";
import { circuitCable } from "@/lib/study/board";
import { estimateFromPoints } from "@/lib/study/kits";
import { useAllKits } from "@/lib/study/kitsStore";
import { useSiteMeasure } from "@/lib/study/measureStore";
import { pointType } from "@/lib/study/points";
import { useSitePoints } from "@/lib/study/pointsStore";
import { usePrices } from "@/lib/study/pricingStore";
import { itemsFromExtraWorks, itemsFromPoints, itemsFromUsage, type QuoteProposal } from "@/lib/study/quoteFromSite";
import type { SiteInfo } from "@/lib/study/sites";
import { useStudyJournal } from "@/lib/study/store";
import { BASE_TRADE, pointTypeTrade } from "@/lib/study/trades/registry";
import { useSiteMaterialUsage } from "@/lib/study/useSiteMaterialUsage";

/**
 * Pozycje wyceny z danych budowy (plan wycen i klientów, 4.4): „Z punktów” (punkty wodne × stawka za punkt z rozliczenia)
 * „Materiał z punktów” (E5: punkty elektryka × zestaw z ceną z cennika; hydraulik wycenia materiał ze zużycia),
 * „Z zużytego materiału” (kształtki i rury × cena z cennika)
 * i „Z robót dodatkowych” (zaakceptowane przez klienta, z kwotą — P2.1). Przyciski pokazują się, gdy jest co dopisać; dopisanie ma
 * „Cofnij”, a pozycje bez stawki lub ceny są wymienione w komunikacie, nie wstawiane po cichu z zerem.
 */
const NO_PRICE: Record<string, string> = { punktów: "stawki", materiału: "ceny", "materiału punktów": "ceny", "robót dodatkowych": "kwoty" };

export function QuoteFromSite({ site, job }: { site: SiteInfo; job: Job }) {
  /** Stawki za punkt, za godzinę i cennik są w złotych: do wyceny w euro wchodzą tylko roboty dodatkowe wpisane w euro. */
  const euro = job.doc?.currency === "EUR";
  const { points } = useSitePoints(site.id);
  const billing = useSiteBilling(site.id);
  const prices = usePrices();
  const fromPoints = useMemo(() => itemsFromPoints(points, billing, job.items), [points, billing, job.items]);
  const kits = useAllKits();
  const { circuits } = useSiteMeasure(site.id);
  const est = useMemo(() => estimateFromPoints(points.filter((p) => (pointTypeTrade(p.type) ?? BASE_TRADE) !== BASE_TRADE), kits, circuitCable(circuits)), [points, kits, circuits]);
  const fromKits = useMemo(() => itemsFromUsage({ total: est.fittings, totalPipes: est.pipes }, prices, job.items), [est, prices, job.items]);
  const usage = useSiteMaterialUsage(site);
  const fromUsage = useMemo(() => itemsFromUsage(usage, prices, job.items), [usage, prices, job.items]);
  const journal = useStudyJournal();
  const works = useMemo(() => siteExtraWorks(journal, site.id).filter((w) => w.accepted !== undefined && (w.amount === undefined || w.currency === job.doc?.currency)), [journal, site.id, job.doc?.currency]);
  const fromWorks = useMemo(() => itemsFromExtraWorks(works, job.items, euro ? undefined : site.rate), [works, job.items, euro, site.rate]);

  function add(p: QuoteProposal, label: string, noKit: string[] = []) {
    const room = QUOTE_ITEMS_MAX - job.items.length;
    let order = job.items.reduce((m, i) => Math.max(m, i.order + 1), 0);
    const added: string[] = [];
    const fits = p.items.slice(0, Math.max(0, room));
    const { undo } = undoableQuoteChange(site.id, () => {
      for (const item of fits) {
        const id = newQuoteItemId();
        if (saveQuoteItem(site.id, { ...item, id, order: order++ })) added.push(id);
      }
    });
    haptic("selection");
    const skipped = [
      noKit.length > 0 && `bez zestawu: ${noKit.join(", ")}`,
      p.noPrice.length > 0 && `bez ${NO_PRICE[label]}: ${p.noPrice.join(", ")}`,
      p.existing.length > 0 && `już w wycenie: ${p.existing.join(", ")}`,
      fits.length < p.items.length && `ponad limit ${QUOTE_ITEMS_MAX} pozycji: ${p.items.length - fits.length}`,
    ].filter(Boolean).join(" · ");
    if (added.length === 0) { toast.info(skipped ? `Nic nie dodano — ${skipped}` : "Nic nie dodano"); return; }
    toastWithUndo(`Dodano z ${label}: ${added.length} ${pluralPl(added.length, ["pozycja", "pozycje", "pozycji"])}`, () => undo(() => { for (const id of added) removeQuoteItem(site.id, id); }),
      { description: skipped || undefined });
  }

  const pointsAvailable = !euro && points.length > 0;
  const usageAvailable = !euro && (usage.total.length > 0 || usage.totalPipes.length > 0);
  const worksAvailable = works.length > 0;
  if (!pointsAvailable && !usageAvailable && !worksAvailable) return null;

  return (
    <div className="flex flex-wrap gap-1.5" data-testid="quote-from-site">
      {pointsAvailable && (
        <Button type="button" size="sm" variant="outline" onClick={() => add(fromPoints, "punktów")} className="coarse:h-11" data-testid="quote-from-points">
          <Hammer className="size-4" aria-hidden />Z punktów{fromPoints.items.length > 0 ? ` (${fromPoints.items.length})` : ""}
        </Button>
      )}
      {!euro && est.covered > 0 && (
        <Button type="button" size="sm" variant="outline" onClick={() => add(fromKits, "materiału punktów", est.uncovered.map((u) => pointType(u.type).label))} className="coarse:h-11" data-testid="quote-from-kits">
          <Cable className="size-4" aria-hidden />Materiał z punktów{fromKits.items.length > 0 ? ` (${fromKits.items.length})` : ""}
        </Button>
      )}
      {usageAvailable && (
        <Button type="button" size="sm" variant="outline" onClick={() => add(fromUsage, "materiału")} className="coarse:h-11" data-testid="quote-from-usage">
          <Package2 className="size-4" aria-hidden />Z zużytego materiału{fromUsage.items.length > 0 ? ` (${fromUsage.items.length})` : ""}
        </Button>
      )}
      {worksAvailable && (
        <Button type="button" size="sm" variant="outline" onClick={() => add(fromWorks, "robót dodatkowych")} className="coarse:h-11" data-testid="quote-from-extra-works">
          <BadgePlus className="size-4" aria-hidden />Z robót dodatkowych{fromWorks.items.length > 0 ? ` (${fromWorks.items.length})` : ""}
        </Button>
      )}
    </div>
  );
}
