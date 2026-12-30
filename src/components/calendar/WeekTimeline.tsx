import { cardVariant } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { addDays, format, isSameDay, isSameMonth } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pl } from "date-fns/locale";
import { ReminderChip } from "./ReminderChip";
import { dayKey, type Occurrence } from "@/lib/reminderOccurrences";
import { AllDayMore } from "./AllDayMore";
import { clockRange } from "@/lib/reminderDuration";
import { carryPieces, clockOf, coveredMinutes, foldAllDay, minutesOfDay, shiftPieces, type TimelinePiece } from "@/lib/dayTimeline";
import { axisPercent, DRAG_STEP_MIN, draggedMinute, termLanes, weekAxisHours, type WeekAxisDay } from "@/lib/weekAxis";
import type { DayShiftType } from "@/lib/shifts";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/dayClock";

/**
 * Oś godzin na kilka dni: tydzień na dużym ekranie (K3.6), 3 dni na tablecie (K2). Każda kolumna ma pasek zmiany
 * z Grafiku i terminy w swojej godzinie. Przeciąganie: w pionie godzina (krok 15 min), w poziomie dzień; każde ma
 * „Cofnij” (`moveToMinute`). Klik w termin edytuje, w puste miejsce dodaje termin na tę godzinę (K1).
 * Termin z czasem trwania ma wysokość tego czasu, a nachodzące na niego stoją obok (`termLanes`).
 * Shift+←/→ przesuwa o dzień, Shift+↑/↓ o 15 min. Ładowany leniwie, żeby nie dokładać paczki.
 */

const HOUR_PX = 44;
const GUTTER_PX = 48;
/** Przesunięcie, od którego klik jest przeciąganiem, a nie edycją. */
const DRAG_THRESHOLD_PX = 6;
/** Wysokość chipa w kolumnie (px); chipy z tej samej godziny układają się jeden pod drugim. */
const CHIP_PX = 26;
/** Od tej wysokości blok mieści godziny nad tytułem. */
const STACKED_PX = 38;

interface WeekTimelineProps {
  /** Pierwszy pokazany dzień i liczba kolumn. */
  from: Date;
  dayCount: number;
  byDay: Map<string, Occurrence[]>;
  titleOf: (noteId: string) => string;
  shiftOf: (key: string) => DayShiftType | undefined;
  onEdit: (occurrence: Occurrence) => void;
  onOpenSeriesSource: (occurrence: Occurrence) => void;
  onMoveToMinute: (occurrence: Occurrence, day: Date, minute: number) => void;
  onAddAt: (day: Date, time: string) => void;
  /** Poprzedni (−1) albo następny (1) zakres dni. */
  onShift: (dir: -1 | 1) => void;
  onSelectDay: (day: Date) => void;
}

interface DragState {
  occ: Occurrence;
  x0: number;
  y0: number;
  moved: boolean;
}

const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function WeekTimeline({ from: firstDay, dayCount, byDay, titleOf, shiftOf, onEdit, onOpenSeriesSource, onMoveToMinute, onAddAt, onShift, onSelectDay }: WeekTimelineProps) {
  const days = Array.from({ length: dayCount }, (_, i) => addDays(firstDay, i));
  const last = days[dayCount - 1];
  const span = dayCount === 7 ? "tydzień" : `${dayCount} dni`;
  const now = useNow();
  const todayKey = dayKey(now);

  // Linia „teraz” (jak w `DayTimeline`): co minutę, tylko gdy dzisiejszy dzień jest w tym tygodniu.
  const [, setMinuteTick] = useState(0);
  const showsToday = days.some((d) => isSameDay(d, new Date()));
  useEffect(() => {
    if (!showsToday) return;
    const id = window.setInterval(() => setMinuteTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [showsToday]);

  // Kolumna dnia: paski zmiany (z nocką z poprzedniego dnia), a minuty terminów bez „cały dzień”.
  const columns = days.map((day) => {
    const key = dayKey(day);
    const timed = (byDay.get(key) ?? []).filter((o) => !o.allDay);
    const shift = shiftOf(key);
    const prevShift = shiftOf(dayKey(addDays(day, -1)));
    const pieces: TimelinePiece[] = [...shiftPieces(shift), ...carryPieces(prevShift)];
    return { day, key, shift, pieces, timed, minutes: timed.flatMap((o) => coveredMinutes(minutesOfDay(o.at), o.duration)) };
  });
  const axisDays: WeekAxisDay[] = columns.map((c) => ({ pieces: c.pieces, minutes: c.minutes }));
  const { from, to } = weekAxisHours(axisDays);
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const bodyHeight = (to - from) * HOUR_PX;
  const nowMin = showsToday ? minutesOfDay(now) : -1;

  const [allDayOpen, setAllDayOpen] = useState(false);

  // Przeciąganie: kliknięcie bez ruchu to edycja, przesunięcie powyżej progu to przeniesienie.
  const dragRef = useRef<DragState | null>(null);
  const [offset, setOffset] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const justDragged = useRef(false);

  function chipKey(occ: Occurrence) {
    return `${occ.noteId}-${occ.at}`;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>, occ: Occurrence) {
    if (occ.isSeries && !occ.isNext) return; // prognozy serii nie przeciągamy
    dragRef.current = { occ, x0: e.clientX, y0: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>, occ: Occurrence) {
    const d = dragRef.current;
    if (!d || chipKey(d.occ) !== chipKey(occ)) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    d.moved = true;
    setOffset({ id: chipKey(occ), dx, dy });
  }

  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>, occ: Occurrence) {
    const d = dragRef.current;
    dragRef.current = null;
    setOffset(null);
    if (!d || chipKey(d.occ) !== chipKey(occ) || !d.moved) return;
    justDragged.current = true;
    // Klik po przeciągnięciu przychodzi od razu albo wcale — bez tego następny zwykły klik by przepadł.
    window.setTimeout(() => { justDragged.current = false; }, 0);
    // Kolumna pod kursorem wyznacza dzień, a przesunięcie w pionie — godzinę.
    const col = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-week-col]");
    if (!col) return;
    const day = days[Number(col.dataset.weekCol)];
    onMoveToMinute(occ, day, draggedMinute(minutesOfDay(occ.at), e.clientY - d.y0, HOUR_PX, from, to));
  }

  return (
    <div className={cn(cardVariant(), "overflow-x-auto")}>
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-1 py-1">
        <Button type="button" variant="ghost" size="icon-sm" onClick={() => onShift(-1)} aria-label={`Poprzedni zakres: ${span}`} className="coarse:size-11"><ChevronLeft className="size-4" aria-hidden /></Button>
        <p className="title-card" aria-live="polite" data-testid="axis-range">
          {format(firstDay, isSameMonth(firstDay, last) ? "d" : "d MMMM", { locale: pl })}–{format(last, "d MMMM", { locale: pl })}
        </p>
        <Button type="button" variant="ghost" size="icon-sm" onClick={() => onShift(1)} aria-label={`Następny zakres: ${span}`} className="coarse:size-11"><ChevronRight className="size-4" aria-hidden /></Button>
      </div>
      <div className={cn("grid", dayCount === 7 && "min-w-176")} style={{ gridTemplateColumns: `${GUTTER_PX}px repeat(${dayCount}, minmax(0, 1fr))` }}>
        {/* Nagłówki dni: klik ustawia wybrany dzień (panel dnia). */}
        <div />
        {columns.map(({ day, key }) => (
          <button
            key={key}
            type="button"
            onClick={() => onSelectDay(day)}
            aria-label={format(day, "EEEE, d MMMM", { locale: pl })}
            className={cn(
              "border-l border-border/50 px-1 py-2 text-center text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              key === todayKey ? "font-semibold text-primary-ink" : "text-muted-foreground",
            )}
          >
            <span className="block capitalize">{format(day, "EEE", { locale: pl })}</span>
            <span className="block font-mono tabular-nums text-sm">{format(day, "d")}</span>
          </button>
        ))}

        {/* Terminy „cały dzień” nad osią. */}
        <div className="px-1 pt-1 text-2xs text-muted-foreground">Cały dzień</div>
        {columns.map(({ key, day }) => {
          const allDay = foldAllDay((byDay.get(key) ?? []).filter((o) => o.allDay), allDayOpen);
          return (
            <div key={key} className="border-l border-t border-border/50 p-1 space-y-1 min-h-6">
              {allDay.shown.map((occ) => {
                const forecast = occ.isSeries && !occ.isNext;
                return (
                  <button
                    key={chipKey(occ)}
                    type="button"
                    onClick={() => (forecast ? onOpenSeriesSource(occ) : onEdit(occ))}
                    aria-label={`${forecast ? "Prognoza serii" : "Edytuj termin"}: ${titleOf(occ.noteId).trim() || "Bez tytułu"}, cały dzień, ${format(day, "d MMMM", { locale: pl })}`}
                    className="flex w-full items-center rounded-control text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11"
                  >
                    <ReminderChip occurrence={occ} title={titleOf(occ.noteId)} detailed className="w-full" />
                  </button>
                );
              })}
              {allDay.hidden > 0 && <AllDayMore hidden={allDay.hidden} open={allDayOpen} onToggle={() => setAllDayOpen((o) => !o)} className="h-7 w-full px-1 text-xs coarse:h-11" />}
            </div>
          );
        })}

        {/* Oś: godziny z lewej, a w każdej kolumnie pasek zmiany i terminy w swojej godzinie. */}
        <div className="relative" style={{ height: bodyHeight }}>
          {hours.map((h, i) => (
            <span key={h} className="absolute left-1 -translate-y-1/2 font-mono text-2xs tabular-nums text-muted-foreground" style={{ top: i * HOUR_PX }}>
              {pad(h)}
            </span>
          ))}
        </div>
        {columns.map((c, colIndex) => {
          const stacked = new Map<number, number>(); // godzina → ile chipów bez czasu trwania już stoi w tej godzinie
          const boxes = c.timed.map((occ) => {
            const m = minutesOfDay(occ.at);
            const top = ((m - from * 60) / 60) * HOUR_PX;
            if (occ.duration) return { top, height: Math.max(CHIP_PX, (Math.min(occ.duration, to * 60 - m) / 60) * HOUR_PX), lasting: true };
            const hour = Math.floor(m / 60);
            const n = stacked.get(hour) ?? 0;
            stacked.set(hour, n + 1);
            return { top: top + n * (CHIP_PX + 2), height: CHIP_PX, lasting: false };
          });
          const lanes = termLanes(boxes);
          return (
            <div
              key={c.key}
              data-week-col={colIndex}
              className="relative cursor-pointer border-l border-border/50"
              style={{ height: bodyHeight }}
              // Klik w puste miejsce kolumny (K1); klawiatura ma „Dodaj termin” w panelu dnia.
              onClick={(e) => {
                if (justDragged.current || (e.target as HTMLElement).closest("button")) return;
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                const hour = from + Math.min(hours.length - 1, Math.max(0, Math.floor(y / HOUR_PX)));
                onAddAt(c.day, pad(hour));
              }}
            >
              {hours.map((h, i) => (
                <span key={h} aria-hidden className="absolute inset-x-0 border-t border-border/40" style={{ top: i * HOUR_PX }} />
              ))}
              {c.pieces.map((p, pi) => {
                const a = Math.max(p.from, from * 60);
                const b = Math.min(p.to, to * 60);
                if (b <= a) return null;
                const color = p.color ?? c.shift?.color ?? "transparent";
                return (
                  <span
                    key={pi}
                    aria-hidden
                    className="absolute inset-x-0.5 rounded-control"
                    style={{
                      top: `${axisPercent(a, from, to)}%`,
                      height: `${((b - a) / ((to - from) * 60)) * 100}%`,
                      background: p.work ? color : `color-mix(in srgb, ${color} 30%, transparent)`,
                      opacity: p.work ? 0.35 : 0.6,
                    }}
                  />
                );
              })}
              {c.timed.map((occ, i) => {
                const m = minutesOfDay(occ.at);
                const { top, height } = boxes[i];
                const { lane, lanes: laneCount } = lanes[i];
                const isForecast = occ.isSeries && !occ.isNext;
                const moving = offset?.id === chipKey(occ);
                // W trakcie przeciągania chip pokazuje godzinę, na której stanie.
                const dropClock = moving && offset ? `${clockOf(draggedMinute(m, offset.dy, HOUR_PX, from, to))} · ` : "";
                const name = titleOf(occ.noteId).trim() || "Bez tytułu";
                return (
                  <button
                    key={chipKey(occ)}
                    type="button"
                    style={{
                      top,
                      height,
                      // Obok siebie: równe pasy w miejscu, które zostawia `inset-x-1`.
                      ...(laneCount > 1 ? { left: `calc(0.25rem + (100% - 0.5rem) * ${lane / laneCount})`, right: "auto", width: `calc((100% - 0.5rem) / ${laneCount} - 1px)` } : {}),
                      transform: moving && offset ? `translate(${offset.dx}px, ${offset.dy}px)` : undefined,
                      zIndex: moving ? 10 : undefined,
                      // Długi blok zajmuje pół ekranu: palec na nim przewija stronę, a nie przenosi termin.
                      touchAction: occ.duration ? undefined : "none",
                      // Przeciągany chip zostaje w DOM swojej kolumny, a wizualnie leci nad inną — bez tego
                      // `elementFromPoint` trafiałby w niego i kolumną byłaby stara. Przechwycenie wskaźnika działa dalej.
                      pointerEvents: moving ? "none" : undefined,
                    }}
                    onPointerDown={(e) => { if (e.pointerType !== "touch" || !occ.duration) onPointerDown(e, occ); }}
                    onPointerMove={(e) => onPointerMove(e, occ)}
                    onPointerUp={(e) => onPointerUp(e, occ)}
                    onPointerCancel={() => { dragRef.current = null; setOffset(null); }}
                    onClick={() => {
                      if (justDragged.current) { justDragged.current = false; return; }
                      if (isForecast) onOpenSeriesSource(occ);
                      else onEdit(occ);
                    }}
                    onKeyDown={(e) => {
                      if (isForecast || !e.shiftKey || !e.key.startsWith("Arrow")) return;
                      e.preventDefault();
                      const at = new Date(occ.at);
                      const vertical = e.key === "ArrowUp" ? -DRAG_STEP_MIN : e.key === "ArrowDown" ? DRAG_STEP_MIN : 0;
                      const minute = m + vertical;
                      if (minute < 0 || minute >= 24 * 60) return;
                      onMoveToMinute(occ, vertical ? at : addDays(at, e.key === "ArrowRight" ? 1 : -1), minute);
                    }}
                    aria-label={isForecast ? `Prognoza serii: ${name}` : `Edytuj termin: ${name}, ${clockRange(occ.at, occ.duration)}`}
                    aria-keyshortcuts={isForecast ? undefined : "Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown"}
                    title={isForecast ? "Prognoza serii — przejdź do najbliższego terminu" : "Przeciągnij w pionie (godzina) lub w poziomie (dzień). Shift+←/→ — przesuń o dzień, Shift+↑/↓ — o 15 min"}
                    className={cn(
                      "absolute inset-x-1 z-raised cursor-grab overflow-hidden rounded-field text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                      isForecast && "cursor-pointer opacity-80",
                      moving && "cursor-grabbing shadow-elevation-3",
                    )}
                  >
                    <ReminderChip occurrence={occ} title={dropClock + titleOf(occ.noteId)} stacked={occ.duration !== undefined && height >= STACKED_PX} className="w-full h-full" nativeTitle={false} />
                  </button>
                );
              })}
              {nowMin >= 0 && c.key === todayKey && nowMin >= from * 60 && nowMin < to * 60 && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 flex items-center" style={{ top: `${axisPercent(nowMin, from, to)}%` }}>
                  <span className="h-px flex-1 bg-[var(--margin)]" />
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
