import { Button } from "@/components/ui/button";
import { useRef } from "react";
import { format, isSameDay } from "date-fns";
import { pl } from "date-fns/locale";
import { ChevronLeft, ChevronRight, HardHat } from "lucide-react";
import { studySummary, type StudyDayMarks } from "@/lib/study/calendarMarks";
import { dayKey, type Occurrence } from "@/lib/reminderOccurrences";
import { holidayName, shiftInk, shiftLabel, shiftTextOnCard, type DayShiftType, isWorkType } from "@/lib/shifts";
import { addDaysToKey, parseDayKey, weekKeys, weekRangeLabel } from "@/lib/week";
import { cn } from "@/lib/utils";
import { calendarDayEdgeClass, dayCellClass, dayNumberClass } from "./dayCellStyles";
import { pluralPl } from "@/lib/plural";

interface WeekStripProps {
  /** Wybrany dzień — jego tydzień pokazuje pasek. */
  day: Date;
  byDay: Map<string, Occurrence[]>;
  shiftOf: (key: string) => DayShiftType | undefined;
  /** Tytuł terminu: na komputerze pasek pokazuje tytuł pierwszego, nie samą liczbę (K3.1). */
  titleOf: (noteId: string) => string;
  /** Znaczniki Pracy (wizyty i dostawy) w dniu — jak w komórce miesiąca. */
  studyOf?: (key: string) => StudyDayMarks | undefined;
  onSelectDay: (day: Date) => void;
}

const terminy = (n: number) => `${n} ${pluralPl(n, ["termin", "terminy", "terminów"])}`;

/**
 * Pasek jednego tygodnia (pn–nd) nad siatką miesiąca: zmiana z Grafiku
 * i liczba terminów każdego dnia, z tym samym wyglądem komórek co w widoku
 * tygodnia w Grafiku. Wybrany dzień jest jedynym przystankiem tabulatora,
 * strzałki ←/→ przechodzą po dniach (też do sąsiedniego tygodnia).
 */
export function WeekStrip({ day, byDay, shiftOf, titleOf, studyOf, onSelectDay }: WeekStripProps) {
  const keys = weekKeys(dayKey(day));
  const selectedKey = dayKey(day);
  const today = new Date();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const focusAfter = useRef<string | null>(null);

  const go = (key: string) => {
    focusAfter.current = key;
    onSelectDay(parseDayKey(key));
  };

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    go(addDaysToKey(selectedKey, step));
  }

  return (
    <section aria-label="Ten tydzień" className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-xs font-medium text-muted-foreground">{weekRangeLabel(keys[0])}</span>
        <span className="flex items-center">
          <Button type="button" onClick={() => go(addDaysToKey(selectedKey, -7))} aria-label="Poprzedni tydzień"
            variant="ghost" size="icon" className="text-muted-foreground">
            <ChevronLeft className="size-4" />
          </Button>
          <Button type="button" onClick={() => go(addDaysToKey(selectedKey, 7))} aria-label="Następny tydzień"
            variant="ghost" size="icon" className="text-muted-foreground">
            <ChevronRight className="size-4" />
          </Button>
        </span>
      </div>
      <div role="group" aria-label="Dni tygodnia" onKeyDown={onKeyDown} className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {keys.map((key, i) => {
          const d = parseDayKey(key);
          const shift = shiftOf(key);
          const dayItems = byDay.get(key) ?? [];
          const count = dayItems.length;
          const work = studySummary(studyOf?.(key));
          const isToday = isSameDay(d, today);
          const selected = key === selectedKey;
          const holiday = holidayName(key);
          const absence = (!!shift && !isWorkType(shift));
          const label = [
            format(d, "d MMMM", { locale: pl }),
            format(d, "EEEE", { locale: pl }),
            isToday ? "dziś" : undefined,
            holiday,
            shift ? `zmiana ${shiftLabel(shift)}` : "bez zmiany",
            count ? terminy(count) : "brak terminów",
            work,
          ].filter(Boolean).join(", ");
          return (
            <button
              key={key}
              ref={(el) => {
                if (el) refs.current.set(key, el); else refs.current.delete(key);
                if (el && focusAfter.current === key) { focusAfter.current = null; el.focus(); }
              }}
              type="button"
              tabIndex={selected ? 0 : -1}
              aria-pressed={selected}
              aria-label={label}
              onClick={() => onSelectDay(d)}
              className={cn(
                dayCellClass(true, isToday), calendarDayEdgeClass, "flex flex-col items-center gap-0.5 min-h-14 coarse:min-h-15 py-1 px-0.5",
                selected && "border-primary/60 bg-[color-mix(in_srgb,var(--primary)_7%,var(--card))] dark:border-primary/60 dark:bg-[color-mix(in_srgb,var(--primary)_12%,var(--card))]",
              )}
            >
              {/* Zaznaczony dzień: tło podbarwione marką — kolor marki na nim nie ma kontrastu 4,5:1 w każdym stylu (Hydraulika). */}
              <span aria-hidden className={cn("text-xs capitalize", selected ? "text-foreground" : i >= 5 ? "text-primary-ink" : "text-muted-foreground")}>
                {format(d, "EEEEEE", { locale: pl })}
              </span>
              <span aria-hidden className={dayNumberClass({ today: isToday, holiday: !!holiday, inMonth: true })}>{format(d, "d")}</span>
              <span aria-hidden className="flex flex-wrap items-center justify-center gap-1 min-h-4">
                {shift && (
                  <span
                    className={cn("rounded px-1 font-display font-bold text-2xs leading-4", absence && "border")}
                    style={absence
                      ? { borderColor: shift.color, backgroundColor: `color-mix(in srgb, ${shift.color} 16%, transparent)`, color: shiftTextOnCard(shift.color) }
                      : { backgroundColor: shift.color, color: shiftInk(shift.color) }}
                  >
                    {shift.short}
                  </span>
                )}
                {shift?.second && (
                  <span className="rounded px-1 font-display font-bold text-2xs" style={{ backgroundColor: shift.second.color, color: shiftInk(shift.second.color) }}>
                    {shift.second.short}
                  </span>
                )}
                {count > 0 && <span className="text-2xs font-medium tabular-nums text-primary-ink">{count}</span>}
                {work && (
                  <span className="flex items-center gap-0.5 text-2xs leading-4 text-muted-foreground">
                    <HardHat className="size-3.5" />
                    {(studyOf?.(key)?.service ?? 0) + (studyOf?.(key)?.delivery ?? 0)}
                  </span>
                )}
              </span>
              {dayItems.length > 0 && (
                <span className="max-sm:hidden w-full truncate text-2xs leading-4 text-primary-ink">{titleOf(dayItems[0].noteId)}</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
