import { memo, useEffect, useRef, useState } from "react";
import { format, isSameDay } from "date-fns";
import { pl } from "date-fns/locale";
import { StickyNote } from "lucide-react";
import { dayKey, type Occurrence } from "@/lib/reminderOccurrences";
import { dayKeyCommand, dayShifts, entryMinutesOn, formatDuration, formatHoursShort, holidayName, shiftInk, shiftTextOnCard, type DayEntry, type ShiftType, isWorkType } from "@/lib/shifts";
import { addDaysToKey, parseDayKey, weekKeys } from "@/lib/week";
import { cn } from "@/lib/utils";
import { useToday } from "@/hooks/useToday";
import { monthEnterClass, type MonthDirection } from "@/hooks/useMonthDirection";
import { stampKey, useStampedDays } from "@/hooks/useStampedDays";
import { useCycleWave, waveDelays } from "@/lib/shifts/cycleWave";
import { dayCellClass, dayNumberClass } from "@/components/calendar/dayCellStyles";
import { ReminderChip } from "@/components/calendar/ReminderChip";
import { DayDropCell, type DayActions } from "./ShiftDnd";
import { dayAriaLabel, dropOverClass } from "./dayLabel";

/** Ile terminów mieści się w dniu, zanim reszta zwinie się w „+N”. */
const MAX_REMINDERS = 3;

interface ShiftWeekViewProps {
  /** Poniedziałek wyświetlanego tygodnia (klucz dnia). */
  weekStart: string;
  days: Record<string, DayEntry>;
  /** Drugie zmiany dni (`ShiftData.second`). */
  second?: Record<string, DayEntry>;
  typesById: Map<string, ShiftType>;
  /** Terminy z Kalendarza pogrupowane w dni — tylko podgląd, bez edycji. */
  remindersByDay: Map<string, Occurrence[]>;
  titleOf: (noteId: string) => string;
  onDay: (dayKey: string) => void;
  /** Strzałką wyszliśmy poza tydzień — podajemy poniedziałek nowego. */
  onWeekChange: (weekStart: string) => void;
  describedBy?: string;
  actions: DayActions;
}

/** Odchylenie od planu i notatka jednej zmiany. */
function EntryDetails({ entry }: { entry: DayEntry | undefined }) {
  return (
    <>
      {entry?.extraMin ? (
        <span className="text-2xs font-medium tabular-nums text-muted-foreground">
          {entry.extraMin > 0 ? "↑" : "↓"} {formatDuration(Math.abs(entry.extraMin))} {entry.extraMin > 0 ? "dłużej" : "krócej"}
        </span>
      ) : null}
      {entry?.note && (
        <span className="flex items-start gap-1 text-xs text-muted-foreground">
          <StickyNote className="size-3.5 mt-0.5 shrink-0" />
          <span className="line-clamp-2 wrap-break-word">{entry.note}</span>
        </span>
      )}
    </>
  );
}

/**
 * Tydzień pn–nd: na telefonie dni jako wiersze, od `sm` jako kolumny. Każdy
 * dzień to jeden przycisk (stuknięcie = pędzel, jak w miesiącu), a terminy
 * z Kalendarza są w nim tylko podglądem. Klawiatura jak w siatce miesiąca:
 * jeden przystanek tabulatora, strzałki po dniach (pion i poziom krokiem
 * jednego dnia), Shift+strzałki przenoszą zmianę, Ctrl+C/V kopiuje wpis.
 */
export const ShiftWeekView = memo(function ShiftWeekView({
  weekStart, days, second, typesById, remindersByDay, titleOf, onDay, onWeekChange, describedBy, actions,
}: ShiftWeekViewProps) {
  const today = useToday();
  const todayKey = dayKey(today);
  const keys = weekKeys(weekStart);
  const wave = useCycleWave();
  const delays = waveDelays(keys, wave);
  const { stamped, cleared } = useStampedDays(`week-${weekStart}`, days, typesById, wave);

  // Kierunek ostatniej zmiany tygodnia — wejście z tej strony, co w miesiącu (stan z poprzedniego renderu).
  const [lastWeek, setLastWeek] = useState<{ start: string; dir: MonthDirection }>({ start: weekStart, dir: 0 });
  let direction = lastWeek.dir;
  if (lastWeek.start !== weekStart) {
    direction = weekStart > lastWeek.start ? 1 : -1;
    setLastWeek({ start: weekStart, dir: direction });
  }

  const [picked, setFocused] = useState<string | null>(null);
  const focused = picked && keys.includes(picked) ? picked : keys.includes(todayKey) ? todayKey : weekStart;

  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  const shouldFocus = useRef(false);
  useEffect(() => {
    if (!shouldFocus.current) return;
    shouldFocus.current = false;
    cellRefs.current.get(focused)?.focus();
  }, [focused, weekStart]);

  function move(to: string) {
    shouldFocus.current = true;
    setFocused(to);
    if (!keys.includes(to)) onWeekChange(weekKeys(to)[0]);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const command = dayKeyCommand(e, 1);
    if (command) {
      e.preventDefault();
      if (command.kind === "copyEntry") actions.copyEntry(focused);
      else if (command.kind === "paste") actions.paste(focused);
      else {
        const target = addDaysToKey(focused, command.deltaDays);
        actions.transfer(focused, target, command.mode);
        move(target);
      }
      return;
    }
    const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      move(e.key === "Home" ? keys[0] : keys[6]);
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      move(addDaysToKey(focused, e.key === "PageUp" ? -7 : 7));
    } else if (steps[e.key] && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      move(addDaysToKey(focused, steps[e.key]));
    }
  }

  const first = parseDayKey(keys[0]);
  const last = parseDayKey(keys[6]);
  const title = `Tydzień ${format(first, "d MMMM", { locale: pl })} – ${format(last, "d MMMM yyyy", { locale: pl })}`;

  return (
    <div role="grid" aria-label={title} aria-describedby={describedBy} className="select-none" onKeyDown={onKeyDown}>
      {/* key = tydzień: nowy tydzień wjeżdża jak nowy miesiąc. */}
      <div key={weekStart} role="row" className={cn("grid grid-cols-1 sm:grid-cols-7 gap-1.5", monthEnterClass(direction))}>
        {keys.map((key, i) => {
          const day = parseDayKey(key);
          const shifts = dayShifts({ days, second }, typesById, key);
          const type = shifts[0]?.type;
          const other = shifts[1];
          const entry = shifts[0]?.entry ?? days[key];
          const holiday = holidayName(key);
          const isToday = isSameDay(day, today);
          const absence = (!!type && !isWorkType(type));
          const occs = remindersByDay.get(key) ?? [];
          const shown = occs.slice(0, MAX_REMINDERS);
          const reminderLabel = occs.length
            ? [`terminy: ${occs.map((o) => `${format(new Date(o.at), "HH:mm")} ${titleOf(o.noteId).trim() || "bez tytułu"}`).join("; ")}`]
            : [];
          const label = dayAriaLabel({ day, today: isToday, holiday, type, entry, other, extra: reminderLabel });

          return (
            <DayDropCell key={key} dayKey={key} draggable={!!entry}>
              {({ dragRef, dragProps, dragging, over }) => (
                <button
                  ref={(el) => { dragRef(el); if (el) cellRefs.current.set(key, el); else cellRefs.current.delete(key); }}
                  {...dragProps}
                  type="button"
                  tabIndex={key === focused ? 0 : -1}
                  onClick={() => { setFocused(key); onDay(key); }}
                  aria-label={label}
                  aria-current={isToday ? "date" : undefined}
                  className={cn(
                    dayCellClass(true, isToday),
                    "w-full flex flex-row sm:flex-col items-start sm:items-stretch gap-3 sm:gap-1.5 p-2 min-h-14 sm:min-h-44",
                    "[@media(hover:hover)]:hover:border-primary/40",
                    dragging && "opacity-40", over && dropOverClass,
                  )}
                >
                  <span aria-hidden className="flex w-10 shrink-0 flex-col items-center gap-0.5 sm:w-auto sm:flex-row sm:justify-between">
                    <span className={cn("text-xs capitalize", i >= 5 ? "text-primary-ink" : "text-muted-foreground")}>
                      {format(day, "EEEEEE", { locale: pl })}
                    </span>
                    <span className={dayNumberClass({ today: isToday, holiday: !!holiday, inMonth: true })}>{format(day, "d")}</span>
                  </span>

                  <span aria-hidden className="flex min-w-0 flex-1 flex-col gap-1 self-stretch">
                    {holiday && <span className="text-2xs leading-tight text-destructive-ink/80">{holiday}</span>}

                    {!type && cleared.has(key) && (
                      <span className="stamp-out block h-7 rounded-field" style={{ backgroundColor: cleared.get(key)!.color }} />
                    )}
                    {type && (
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          key={entry ? stampKey(entry) : undefined}
                          className={cn("relative rounded-field px-2 py-0.5 text-center font-display font-bold text-sm leading-tight", absence ? "border-[1.5px]" : "shadow-elevation-1", delays.has(key) ? "stamp-wave" : stamped.has(key) && "stamp-in")}
                          style={{ ...(delays.has(key) && { "--stamp-delay": `${delays.get(key)}ms` }), ...(absence
                            ? { borderColor: type.color, backgroundColor: `color-mix(in srgb, ${type.color} 16%, transparent)`, color: shiftTextOnCard(type.color), "--stamp": type.color }
                            : { backgroundColor: type.color, color: shiftInk(type.color), "--stamp": type.color }) } as React.CSSProperties}
                        >
                          {absence ? type.name : type.short}
                        </span>
                        {!absence && (
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {type.start}–{type.end} · {formatHoursShort(entryMinutesOn(type, entry, key))} h
                          </span>
                        )}
                      </span>
                    )}
                    <EntryDetails entry={entry} />
                    {other && (
                      <span data-testid="second-shift" className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="rounded-field px-2 text-center font-display font-bold text-sm shadow-elevation-1"
                          style={{ backgroundColor: other.type.color, color: shiftInk(other.type.color) }}>
                          {other.type.short}
                        </span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {other.type.start}–{other.type.end} · {formatHoursShort(entryMinutesOn(other.type, other.entry, key))} h
                        </span>
                      </span>
                    )}
                    <EntryDetails entry={other?.entry} />
                    {shown.map((occ) => (
                      <ReminderChip key={`${occ.noteId}-${occ.at}`} occurrence={occ} title={titleOf(occ.noteId)} />
                    ))}
                    {occs.length > shown.length && (
                      <span className="text-2xs text-muted-foreground pl-1">+{occs.length - shown.length} więcej</span>
                    )}
                  </span>
                </button>
              )}
            </DayDropCell>
          );
        })}
      </div>
    </div>
  );
});
