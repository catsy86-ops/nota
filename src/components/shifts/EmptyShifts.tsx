import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sketch } from "@/components/art/Sketch";
import { EMPTY_GLYPHS } from "@/lib/emptyGlyphs";
import { StatusPanel } from "@/components/StatusPanel";
import { addDaysToKey } from "@/lib/week";
import { TAP } from "@/lib/platform";
import type { DayEntry } from "@/lib/shifts";

/**
 * G2.2: pusty miesiąc i pusty tydzień mają ten sam pusty stan. Z wcześniejszymi dniami proponujemy
 * przedłużenie cyklu. Nic nie renderuje, gdy w widocznym okresie jest choć jeden wpis.
 */
export function EmptyShifts({ days, isWeek, weekStart, monthKey, hasTemplates, patternInPalette = false, onPattern, onTemplate, onCopyPreviousMonth, className }: {
  days: Record<string, DayEntry>;
  isWeek: boolean;
  weekStart: string;
  /** `YYYY-MM` pokazywanego miesiąca. */
  monthKey: string;
  /** Są zapisane szablony tygodnia; bez nich ten przycisk prowadziłby do pustej listy. */
  hasTemplates: boolean;
  /**
   * Telefon, Grafik bez żadnego wpisu (2.5): główną akcją jest wypełniony „Cykl” w palecie nad siatką, więc tutaj zostaje
   * tylko zdanie, które do niego kieruje. Drugi taki sam przycisk stał pod siatką, poza pierwszym ekranem.
   */
  patternInPalette?: boolean;
  onPattern: () => void;
  onTemplate: () => void;
  onCopyPreviousMonth: () => void;
  className?: string;
}) {
  const empty = isWeek
    ? !Array.from({ length: 7 }, (_, i) => addDaysToKey(weekStart, i)).some((k) => days[k])
    : !Object.keys(days).some((k) => k.startsWith(monthKey));
  if (!empty) return null;
  // C3: jedna główna akcja, a obok tylko te, które mają z czego skorzystać (jest szablon, jest co skopiować).
  const [y, m] = monthKey.split("-").map(Number);
  const prevKey = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const canCopy = !isWeek && Object.keys(days).some((k) => k.startsWith(prevKey));
  const extend = !isWeek && Object.keys(days).some((k) => k < `${monthKey}-01`);
  return (
    // Ten sam pusty stan co w innych działach (`StatusPanel`, nowy plan 2.5): przerywana ramka, szkic kalendarza.
    <section aria-label={isWeek ? "Pusty tydzień" : "Pusty miesiąc"} className={cn("mb-3", className)}>
      <StatusPanel size="inline" art={<Sketch paths={EMPTY_GLYPHS.week!} size="inline" />} className="p-4"
        title={isWeek ? "W tym tygodniu nie ma zmian." : "W tym miesiącu nie ma jeszcze zmian."}
        description={patternInPalette ? `${TAP} dni po kolei albo nałóż powtarzalny układ przyciskiem „Cykl” nad kalendarzem.` : undefined}
        actions={(!patternInPalette || hasTemplates || canCopy) &&
          <>
            {!patternInPalette && (
              <Button type="button" onClick={onPattern} className="coarse:h-11">
                {extend ? "Przedłuż cykl" : "Nałóż cykl"}
              </Button>
            )}
            {hasTemplates && (
              <Button type="button" onClick={onTemplate} variant="outline" className="coarse:h-11">
                Szablon tygodnia
              </Button>
            )}
            {canCopy && (
              <Button type="button" onClick={onCopyPreviousMonth} variant="outline" className="coarse:h-11">
                Skopiuj poprzedni miesiąc
              </Button>
            )}
          </>
        } />
    </section>
  );
}
