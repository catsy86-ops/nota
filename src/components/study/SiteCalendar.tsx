import { dateMonthYear } from "@/lib/dateFormat";
import { prefersReducedMotion } from "@/lib/motion";
import { useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { latestMonth, monthGrid, shiftMonth } from "@/lib/study/siteCalendar";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];

/** Przewija oś dziennika do dnia (sekcja z `data-journal-day`) i ustawia na nim fokus dla klawiatury i czytnika. */
function scrollToDay(key: string) {
  const el = document.querySelector<HTMLElement>(`[data-journal-day="${key}"]`);
  if (!el) return;
  const reduce = prefersReducedMotion();
  el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/**
 * P4.3 Kalendarz budowy nad osią (przy wybranej budowie): miesiąc z liczbą wpisów dnia i znacznikami decyzji (D),
 * robót dodatkowych (+) i otwartych problemów (!). Dni z wpisami przewijają oś. Domyślnie zwinięty.
 */
export function SiteCalendar({ entries }: { entries: readonly JournalEntry[] }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => latestMonth(entries, Date.now()));
  const weeks = useMemo(() => monthGrid(month.year, month.month, entries), [month, entries]);
  const title = dateMonthYear(new Date(month.year, month.month, 1));

  return (
    <section aria-label="Kalendarz budowy" className={cardVariant()} data-testid="site-calendar">
      <Button type="button" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="site-calendar-grid"
        className="h-auto w-full justify-start gap-2 rounded-card px-3 py-2 text-left font-normal coarse:min-h-11">
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex-1 font-medium">Kalendarz budowy</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
      </Button>
      {open && (
        <div id="site-calendar-grid" className="space-y-1.5 border-t border-dashed border-border px-3 pb-3 pt-2">
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Poprzedni miesiąc"><ChevronLeft className="size-4" aria-hidden /></Button>
            <p className="flex-1 text-center text-sm font-medium capitalize" aria-live="polite" data-testid="site-calendar-month">{title}</p>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Następny miesiąc"><ChevronRight className="size-4" aria-hidden /></Button>
          </div>
          <table className="w-full table-fixed text-center text-xs">
            <thead>
              <tr>{WEEKDAYS.map((d) => <th key={d} scope="col" className="pb-1 font-normal text-muted-foreground">{d}</th>)}</tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w[0].key}>
                  {w.map((d) => (
                    <td key={d.key} className="p-0.5">
                      {d.inMonth && d.count > 0 ? (
                        <Button type="button" variant="chip" onClick={() => scrollToDay(d.key)} data-calendar-day={d.key}
                          aria-label={`${d.day} — ${d.count} ${d.count === 1 ? "wpis" : d.count < 5 ? "wpisy" : "wpisów"}${d.decision ? ", decyzja" : ""}${d.extra ? ", roboty dodatkowe" : ""}${d.problem ? ", otwarty problem" : ""}`}
                          className="h-auto w-full flex-col gap-0 rounded-field border-primary/40 bg-primary/10 px-0 py-1 text-xs font-medium text-foreground coarse:min-h-11">
                          <span className="tabular-nums">{d.day}</span>
                          <span className="font-mono text-2xs text-primary-ink" aria-hidden>
                            {d.count}{d.decision ? " D" : ""}{d.extra ? " +" : ""}{d.problem ? " !" : ""}
                          </span>
                        </Button>
                      ) : (
                        // Dni spoza miesiąca puste — tylko wypełniają siatkę tygodnia.
                        <span className="block py-1 tabular-nums text-muted-foreground">{d.inMonth ? d.day : ""}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ui-hint">Liczba wpisów; D — decyzja, + — roboty dodatkowe, ! — otwarty problem. Stuknij dzień, żeby przejść do wpisów.</p>
        </div>
      )}
    </section>
  );
}
