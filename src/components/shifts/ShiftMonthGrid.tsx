import { memo, useEffect, useMemo, useRef, useState } from "react";
import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { pl } from "date-fns/locale";
import { dayKey } from "@/lib/reminderOccurrences";
import { dayKeyCommand, dayShifts, entryMinutesOn, formatHoursShort, holidayName, nightMinutes, shiftInk, shiftTextOnCard, type DayEntry, type ShiftType, isWorkType } from "@/lib/shifts";
import { addDaysToKey } from "@/lib/week";
import { cn } from "@/lib/utils";
import { useToday } from "@/hooks/useToday";
import { monthEnterClass, useMonthDirection } from "@/hooks/useMonthDirection";
import { stampKey, useStampedDays } from "@/hooks/useStampedDays";
import { dayCellClass, dayNumberClass, holidayDotClass, holidayNameClass, weekdayHeadClass } from "@/components/calendar/dayCellStyles";
import { useCycleWave, waveDelays } from "@/lib/shifts/cycleWave";
import { DayDropCell, type DayActions } from "./ShiftDnd";
import { dayAriaLabel, dropOverClass } from "./dayLabel";

interface ShiftMonthGridProps {
  month: Date;
  days: Record<string, DayEntry>;
  /** Drugie zmiany dni (`ShiftData.second`). */
  second?: Record<string, DayEntry>;
  typesById: Map<string, ShiftType>;
  onDay: (dayKey: string) => void;
  /** Klik w dzień spoza miesiąca albo wyjście strzałką poza miesiąc. */
  onMonthChange: (month: Date) => void;
  /** Id tekstu opisującego, co zrobi stuknięcie (wybrany pędzel). */
  describedBy?: string;
  /**Dni, przed którymi za krótki odpoczynek (< 11 h) — znacznik ⚠ w komórce. */
  shortRestDays?: ReadonlySet<string>;
  /** Nakładka drugiego grafiku (tylko do odczytu): pasek koloru zmiany w dniu. */
  overlay?: { days: Record<string, DayEntry>; second?: Record<string, DayEntry>; typesById: Map<string, ShiftType> } | null;
  /** Przenoszenie i kopiowanie wpisów z klawiatury (Shift+strzałki, Ctrl+C/V). */
  actions: DayActions;
  /** Od której godziny zaczyna się noc (do znacznika ☾). */
  nightFrom?: number;
}

/** Znacznik w komórce dnia; `label` idzie do etykiety dla czytnika ekranu. */
interface CellMark { id: string; glyph: string; className: string; label: string }

/** Godziny w niskim chipie dnia z dwiema zmianami; na telefonie zostaje sam skrót. */
const ChipHours = ({ type, entry, dayKey: key }: { type: ShiftType; entry: DayEntry; dayKey: string }) => (
  <span className="hidden font-sans font-normal tabular-nums opacity-90 sm:inline"> {formatHoursShort(entryMinutesOn(type, entry, key))} h</span>
);

/** Ile znaczników widać w komórce; reszta jest tylko w etykiecie. */
const MAX_MARKS = 2;

const WEEK = { weekStartsOn: 1 } as const;

/**
 * Miesiąc w siatce 7 kolumn, od poniedziałku. Każdy dzień to przycisk —
 * stuknięcie robi to, co wybrany pędzel. Klawiatura jak w `calendar/MonthGrid`:
 * siatka to jeden przystanek tabulatora, strzałki po dniach, PageUp/PageDown
 * po miesiącach, Home/End po tygodniu; Enter/Spacja = stuknięcie.
 */
export const ShiftMonthGrid = memo(function ShiftMonthGrid({ month, days, second, typesById, onDay, onMonthChange, describedBy, shortRestDays, overlay, actions, nightFrom = 22 }: ShiftMonthGridProps) {
  const wave = useCycleWave();
  const today = useToday();
  const direction = useMonthDirection(month);
  const { stamped, cleared } = useStampedDays(`${month.getFullYear()}-${month.getMonth()}`, days, typesById, wave);
  const weeks = useMemo(() => {
    const all = eachDayOfInterval({ start: startOfWeek(month, WEEK), end: endOfWeek(endOfMonth(month), WEEK) });
    const out: Date[][] = [];
    for (let i = 0; i < all.length; i += 7) out.push(all.slice(i, i + 7));
    return out;
  }, [month]);
  const delays = useMemo(() => waveDelays(wave.size ? weeks.flat().map(dayKey) : [], wave), [wave, weeks]);

  // Dzień z fokusem tabulatora: dziś w bieżącym miesiącu, inaczej pierwszy dzień.
  const [picked, setFocused] = useState<Date | null>(null);
  const focused = picked && isSameMonth(picked, month) ? picked : isSameMonth(today, month) ? today : startOfMonth(month);

  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  const shouldFocus = useRef(false);
  useEffect(() => {
    if (!shouldFocus.current) return;
    shouldFocus.current = false;
    cellRefs.current.get(dayKey(focused))?.focus();
  }, [focused, month]);

  function move(to: Date) {
    shouldFocus.current = true;
    setFocused(to);
    if (!isSameMonth(to, month)) onMonthChange(startOfMonth(to));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const moves: Record<string, () => Date> = {
      ArrowRight: () => addDays(focused, 1),
      ArrowLeft: () => addDays(focused, -1),
      ArrowDown: () => addDays(focused, 7),
      ArrowUp: () => addDays(focused, -7),
      Home: () => startOfWeek(focused, WEEK),
      End: () => endOfWeek(focused, WEEK),
      PageUp: () => addMonths(focused, -1),
      PageDown: () => addMonths(focused, 1),
    };
    const command = dayKeyCommand(e, 7);
    if (command) {
      e.preventDefault();
      const key = dayKey(focused);
      if (command.kind === "copyEntry") actions.copyEntry(key);
      else if (command.kind === "paste") actions.paste(key);
      else {
        const target = addDaysToKey(key, command.deltaDays);
        actions.transfer(key, target, command.mode);
        // Fokus idzie za zmianą — kolejne Shift+strzałki przesuwają ją dalej.
        const [y, m, d] = target.split("-").map(Number);
        move(new Date(y, m - 1, d));
      }
      return;
    }
    const to = moves[e.key];
    if (!to) return;
    e.preventDefault();
    move(to());
  }

  return (
    <div role="grid" aria-label={format(month, "LLLL yyyy", { locale: pl })} aria-describedby={describedBy}
      className="select-none" onKeyDown={onKeyDown}>
      <div role="row" className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1">
        {weeks[0].map((d, i) => (
          <div key={i} role="columnheader" aria-label={format(d, "EEEE", { locale: pl })}
            className={weekdayHeadClass(i)}>
            {format(d, "EEEEEE", { locale: pl })}
          </div>
        ))}
      </div>
      {/* key = miesiąc: nowa siatka gra wejście z kierunku nawigacji. */}
      <div key={`${month.getFullYear()}-${month.getMonth()}`} className={cn("space-y-1 sm:space-y-1.5", monthEnterClass(direction))}>
        {weeks.map((week) => (
          <div key={dayKey(week[0])} role="row" className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {week.map((day) => {
              const key = dayKey(day);
              // Najwyżej dwie zmiany, wcześniejsza pierwsza.
              const shifts = dayShifts({ days, second }, typesById, key);
              const type = shifts[0]?.type;
              const other = shifts[1];
              const entry = shifts[0]?.entry ?? days[key];
              const entries = shifts.length > 0 ? shifts.map((s) => s.entry) : entry ? [entry] : [];
              const holiday = holidayName(key);
              const inMonth = isSameMonth(day, month);
              const isToday = isSameDay(day, today);
              const absence = (!!type && !isWorkType(type));
              // Święto: etykieta zaczyna się od tego, co widać w komórce („1 Nowy Rok”) — WCAG 2.5.3, axe 4.14;
              // data i reszta w nawiasie (axe pomija nawiasy przy porównaniu z widocznym tekstem).
              const label = holiday
                ? `${format(day, "d")} ${holiday} (${dayAriaLabel({ day, today: isToday, type, entry, other })})`
                : dayAriaLabel({ day, today: isToday, holiday, type, entry, other });
              // Fala po nałożeniu cyklu: opóźnienie według kolejności dnia. Ograniczony ruch wyłącza ją w CSS.
              const delay = delays.get(key);
              const waveStyle = delay !== undefined ? ({ "--stamp-delay": `${delay}ms` } as React.CSSProperties) : undefined;
              const overlaid = overlay ? dayShifts(overlay, overlay.typesById, key).map((s) => s.type) : [];
              const overlayName = overlaid.length ? `, nakładka: ${overlaid.map((t) => t.name).join(" i ")}` : "";
              // Znaczniki w komórce: najwyżej dwa widoczne, reszta trafia do etykiety dla czytnika.
              const marks: CellMark[] = [];
              if (shortRestDays?.has(key)) marks.push({ id: "rest", glyph: "⚠", className: "text-2xs leading-none font-bold text-destructive-ink", label: "krótki odpoczynek" });
              const extraMin = entries.reduce((sum, e) => sum + (e.extraMin ?? 0), 0);
              if (extraMin) marks.push({ id: "extra", glyph: extraMin > 0 ? "↑" : "↓", className: "text-2xs leading-none font-bold", label: extraMin > 0 ? "nadgodziny" : "wyszedł wcześniej" });
              if (shifts.some((s) => nightMinutes(s.type, nightFrom) > 0)) marks.push({ id: "night", glyph: "☾", className: "text-2xs leading-none", label: "godziny nocne" });
              const offPlan = entries.some((e) => e.offSchedule);
              if (offPlan || entries.some((e) => e.inLieu)) marks.push({ id: "off", glyph: "•", className: "text-2xs leading-none font-bold text-muted-foreground", label: offPlan ? "poza grafikiem" : "w zamian" });
              if (entries.some((e) => e.note)) marks.push({ id: "note", glyph: "•", className: "text-2xs leading-none text-foreground/60", label: "notatka" });
              const marksLabel = marks.length ? `, ${marks.map((m) => m.label).join(", ")}` : "";

              return (
                <DayDropCell key={key} dayKey={key} draggable={!!entry}>
                  {({ dragRef, dragProps, dragging, over }) => (
                  <button
                    ref={(el) => { dragRef(el); if (el) cellRefs.current.set(key, el); else cellRefs.current.delete(key); }}
                    {...dragProps}
                    type="button"
                    tabIndex={isSameDay(day, focused) ? 0 : -1}
                    // Dzień spoza miesiąca przełącza miesiąc — malowanie go było ledwo widoczne.
                    onClick={() => { setFocused(day); if (inMonth) onDay(key); else onMonthChange(startOfMonth(day)); }}
                    aria-label={inMonth ? `${label}${marksLabel}${overlayName}` : `${label} — przejdź do miesiąca`}
                    aria-current={isToday ? "date" : undefined}
                    title={holiday ?? entries.find((e) => e.note)?.note}
                    className={cn(
                      dayCellClass(inMonth, isToday), "w-full flex flex-col items-stretch min-h-15 sm:min-h-20 p-1",
                      inMonth && "[@media(hover:hover)]:hover:border-primary/40",
                      dragging && "opacity-40", over && dropOverClass,
                    )}
                  >
                    <span className="flex items-center justify-between">
                      <span className={dayNumberClass({ today: isToday, holiday: !!holiday, inMonth })}>
                        {format(day, "d")}
                      </span>
                      <span className="flex gap-0.5 mr-0.5" aria-hidden>
                        {/* Na telefonie nazwa święta i godziny się nie mieszczą — zostaje znacznik, nie sam kolor. */}
                        {holiday && <span className={holidayDotClass(inMonth)} />}
                        {marks.slice(0, MAX_MARKS).map((m) => (
                          <span key={m.id} className={m.className}>{m.glyph}</span>
                        ))}
                      </span>
                    </span>
                    {/* Spacja w DOM: bez niej axe sklejał „24” i „Wigilia” w jedno słowo (flex jej nie rysuje). */}
                    {holiday && " "}
                    {holiday && <span aria-hidden className={holidayNameClass(inMonth)}>{holiday}</span>}
                    {overlaid.length > 0 && (
                      <span aria-hidden className="mt-auto flex w-full gap-0.5">
                        {overlaid.map((t, i) => <span key={i} className="h-1 flex-1 rounded-full" style={{ backgroundColor: t.color }} />)}
                      </span>
                    )}
                    {/* Wyczyszczony dzień: puste, kolorowe „odbicie” gaśnie w miejscu chipa. */}
                    {!type && cleared.has(key) && (
                      <span aria-hidden className="stamp-out absolute inset-x-1 bottom-1 h-7 sm:h-11 rounded-field"
                        style={{ backgroundColor: cleared.get(key)!.color }} />
                    )}
                    {type && (
                      <span
                        // key: zmiana rodzaju lub godzin to nowy chip — pieczątka gra od początku.
                        key={entry ? stampKey(entry) : undefined}
                        aria-hidden
                        // Nieobecność: jasne tło w kolorze rodzaju i cienka ramka. Przerywana ramka wyglądała jak puste miejsce do wypełnienia.
                        className={cn("relative mt-auto rounded-field px-1 py-0.5 text-center leading-tight", absence ? "border-[1.5px]" : "shadow-elevation-1 ring-1 ring-foreground", !inMonth && "opacity-50", delay !== undefined ? "stamp-wave" : stamped.has(key) && "stamp-in")}
                        style={{ ...waveStyle, ...(absence
                          ? { borderColor: type.color, backgroundColor: `color-mix(in srgb, ${type.color} 16%, transparent)`, color: shiftTextOnCard(type.color), "--stamp": type.color } as React.CSSProperties
                          : { backgroundColor: type.color, color: shiftInk(type.color), "--stamp": type.color } as React.CSSProperties) }}
                      >
                        {/* Dwie zmiany: dwa niskie chipy jeden pod drugim, żeby na telefonie oba skróty były całe. */}
                        <span className={cn("block font-display font-bold", other ? "text-2xs" : "text-sm")}>{type.short}{other && !absence && <ChipHours type={type} entry={entry} dayKey={key} />}</span>
                        {!absence && !other && (
                          <span className="hidden sm:block text-2xs opacity-90 tabular-nums">
                            {formatHoursShort(entryMinutesOn(type, entry, key))} h{entry?.extraMin ? (entry.extraMin > 0 ? " ↑" : " ↓") : ""}
                          </span>
                        )}
                      </span>
                    )}
                    {other && (
                      <span aria-hidden data-testid="second-shift"
                        className={cn("relative mt-1 block rounded-field px-1 py-0.5 text-center font-display font-bold text-2xs shadow-elevation-1 ring-1 ring-foreground", !inMonth && "opacity-50")}
                        style={{ backgroundColor: other.type.color, color: shiftInk(other.type.color) }}>
                        {other.type.short}<ChipHours type={other.type} entry={other.entry} dayKey={key} />
                      </span>
                    )}
                  </button>
                  )}
                </DayDropCell>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
});
