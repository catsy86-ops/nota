import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { pluralPl } from "@/lib/plural";
import type { SiteTally } from "@/lib/study/siteTally";
import type { PointsProgress } from "@/lib/study/points";
import { useTradePack } from "./tradeContext";

/** Przewija kartę do panelu (etapy, braki, zamówienie) — przy długiej liście etapów braki są daleko w dół. */
function scrollToPanel(testId: string) {
  const el = document.querySelector(`[data-testid="site-card"] [data-testid="${testId}"]`);
  const reduce = prefersReducedMotion();
  el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

const positionsPl = (n: number) => pluralPl(n, ["pozycja", "pozycje", "pozycji"]);

/**
 * Liczniki budowy jak rubryki w zeszycie: etapy, punkty (gdy są, H2.2), braki do zamówienia, kształtki do zamówienia.
 * Stuknięcie przewija do panelu. „Brakuje” na czerwono (jak w panelu braków), zero wyciszone.
 */
export function SiteTallyBar({ tally, points, onSelect }: { tally: SiteTally; /** H2.2: punkty gotowe z wszystkich; komórka tylko, gdy są punkty. */ points?: PointsProgress; /** B2.2: karta w segmentach — najpierw przełącza segment z panelem, potem przewija. */ onSelect?: (panelId: string) => void }) {
  const { material } = useTradePack();
  const cells = [
    { id: "site-stages", label: "Etapy", value: `${tally.stages.done}/${tally.stages.total}`, tone: "plain", sub: null,
      aria: `Etapy: ${tally.stages.done} z ${tally.stages.total}` },
    ...(points && points.total > 0 ? [{ id: "site-points", label: "Punkty", value: `${points.done}/${points.total}`, tone: "plain", sub: null,
      aria: `Punkty: ${points.done} z ${points.total} gotowe` }] as const : []),
    { id: "site-shortages", label: "Braki", value: String(tally.missing), tone: tally.missing > 0 ? "alarm" : "quiet",
      sub: tally.ordered > 0 ? `w drodze ${tally.ordered}` : null,
      aria: `Braki: ${tally.missing} do zamówienia${tally.ordered > 0 ? `, ${tally.ordered} w drodze` : ""}` },
    { id: "site-order", label: "Zamówić", value: String(tally.order), tone: tally.order > 0 ? "plain" : "quiet",
      sub: tally.order > 0 ? positionsPl(tally.order) : null,
      aria: `Do zamówienia: ${tally.order} ${positionsPl(tally.order)} ${material.pieces.gen}` },
  ] as const;
  return (
    <nav aria-label="Stan budowy" className={cn("grid divide-x divide-dashed divide-border rounded-card border border-border bg-muted/30", cells.length === 4 ? "grid-cols-4" : "grid-cols-3")} data-testid="site-tally">
      {cells.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => { if (!onSelect) { scrollToPanel(c.id); return; } onSelect(c.id); requestAnimationFrame(() => scrollToPanel(c.id)); }}
          className="pressable flex min-w-0 flex-col items-start gap-1 px-2 py-2 text-left sm:px-3 lg:px-2 first:rounded-l-xl last:rounded-r-xl hover:bg-muted/60 coarse:min-h-11"
        >
          {/* Nazwa z treści, nie z aria-label: skrót „0/7” na ekranie, pełne zdanie dla czytnika (WCAG 2.5.3). */}
          <span className="sr-only">{c.aria}</span>
          <span className="section-caps" aria-hidden>{c.label}</span>
          <span aria-hidden className={cn("font-mono text-lg leading-none tabular-nums", c.tone === "alarm" ? "text-destructive-ink" : c.tone === "quiet" ? "text-muted-foreground" : "text-foreground")}>{c.value}</span>
          {c.sub && <span aria-hidden className="max-w-full truncate text-2xs text-muted-foreground">{c.sub}</span>}
        </button>
      ))}
    </nav>
  );
}
