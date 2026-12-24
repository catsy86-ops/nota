import { prefersReducedMotion } from "@/lib/motion";
import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import { ArrowRight, ChevronDown, Pencil, Plus } from "lucide-react";
import { ReminderChip } from "./ReminderChip";
import type { Occurrence } from "@/lib/reminderOccurrences";
import { axisRows, carryPieces, clockOf, hourBackground, minutesOfDay, shiftPieces, timelineHours } from "@/lib/dayTimeline";
import type { ShiftType } from "@/lib/shifts";
import { useNow } from "@/lib/dayClock";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Widok dnia z osią godzin (drugi widok panelu dnia, obok listy).
 *
 * Zmiana z Grafiku ma godziny, więc rysuje się jako pasek w lewej kolumnie — gradient
 * w każdym wierszu, z przerwą jaśniejszą. Przypomnienie to punkt: stoi w swojej godzinie
 * z dokładnym czasem. Terminy „cały dzień” są u góry, bez godziny.
 *
 * Długi odcinek bez zmiany i terminów zwija się do wiersza „10:00–17:00 wolne” (2.7); przycisk go rozwija.
 *
 * Ta sama obsługa co w liście: klik edytuje, Shift+←/→ przesuwa o dzień, prognozę serii
 * otwiera najbliższy zapisany termin.
 */

interface DayTimelineProps {
  /** Dzisiejszy dzień: rysuje linię „teraz” i przewija do niej (K4.4). */
  showNow?: boolean;
  occurrences: Occurrence[];
  titleOf: (noteId: string) => string;
  shift?: ShiftType;
  /** Zmiana z poprzedniego dnia — jej część po północy (nocka) pokazuje się też tutaj (K2.7). */
  prevShift?: ShiftType;
  /** Przewijany pojemnik osi (Dziś): linia „teraz” centruje się tylko w nim, strona stoi w miejscu. */
  scrollWithin?: RefObject<HTMLElement | null>;
  onEdit: (occurrence: Occurrence) => void;
  onMoveByDays: (occurrence: Occurrence, days: number) => void;
  onOpenSeriesSource: (occurrence: Occurrence) => void;
  /** Stuknięcie w pusty fragment godziny (K1): nowy termin o `hour`:00. Brak = oś tylko do odczytu. */
  onAddAt?: (hour: number) => void;
}

const itemClass = "group w-full flex items-center gap-2 rounded-field hover:bg-muted/60 transition-colors p-0.5 -m-0.5 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function TimelineItem({ occ, title, onEdit, onMoveByDays, onOpenSeriesSource }: {
  occ: Occurrence;
  title: string;
  onEdit: DayTimelineProps["onEdit"];
  onMoveByDays: DayTimelineProps["onMoveByDays"];
  onOpenSeriesSource: DayTimelineProps["onOpenSeriesSource"];
}) {
  // Nazwa w kolejności z ekranu („15:00 Odbiór”), żeby sterowanie głosem trafiało w to, co widać (WCAG 2.5.3).
  const name = `${occ.allDay ? "cały dzień" : clockOf(minutesOfDay(occ.at))} ${title.trim() || "Bez tytułu"}`;
  if (occ.isSeries && !occ.isNext) {
    return (
      <button
        type="button"
        onClick={() => onOpenSeriesSource(occ)}
        aria-label={`Prognoza serii: ${name} — przejdź do najbliższego terminu`}
        className={itemClass}
      >
        <ReminderChip occurrence={occ} title={title} detailed className="min-w-0 flex-1" />
        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 coarse:opacity-100 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onEdit(occ)}
      onKeyDown={(e) => {
        if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        onMoveByDays(occ, e.key === "ArrowRight" ? 1 : -1);
      }}
      aria-label={`Edytuj termin: ${name}`}
      aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"
      title="Shift+←/→ — przesuń o dzień"
      className={itemClass}
    >
      <ReminderChip occurrence={occ} title={title} detailed className="min-w-0 flex-1" />
      <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 coarse:opacity-100 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
    </button>
  );
}

const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function DayTimeline({ showNow = false, occurrences, titleOf, shift, prevShift, scrollWithin, onEdit, onMoveByDays, onOpenSeriesSource, onAddAt }: DayTimelineProps) {
  const nowRef = useRef<HTMLSpanElement>(null);
  // Linia „teraz” idzie co minutę (K4.4): minutowy sygnał przerysowuje oś tylko dla dzisiejszego dnia.
  const now = useNow(showNow ? 60_000 : 0);
  const nowMin = showNow ? minutesOfDay(now) : -1;
  useEffect(() => {
    if (!showNow) return;
    const reduce = prefersReducedMotion();
    const box = scrollWithin?.current;
    const line = nowRef.current;
    if (box && line) {
      // Metoda zamiast `scrollTop +=`: element przychodzi w propsach, a React Compiler nie pozwala ich modyfikować.
      box.scrollBy({ top: line.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 });
      return;
    }
    line?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [showNow, scrollWithin]);
  const own = shiftPieces(shift);
  const pieces = [...own, ...carryPieces(prevShift)];
  const allDay = occurrences.filter((o) => o.allDay);
  const timed = occurrences.filter((o) => !o.allDay);
  const minutes = timed.map((o) => minutesOfDay(o.at));
  const rows = axisRows(timelineHours(pieces, minutes), pieces, minutes, nowMin);
  // Rozwinięte godziny, nie odcinki: gdy linia „teraz” albo nowy termin podzieli odcinek, obie części zostają otwarte.
  const [openHours, setOpenHours] = useState<ReadonlySet<number>>(new Set());
  // Dzień bez własnej zmiany po nocce: godziny po północy w kolorze nocki, inaczej wyglądałyby na puste.
  const color = (own.length > 0 ? shift : prevShift)?.color ?? "transparent";
  const itemProps = { titleOf, onEdit, onMoveByDays, onOpenSeriesSource };

  const renderHour = (h: number) => {
    const here = timed.filter((o) => Math.floor(minutesOfDay(o.at) / 60) === h);
    const bg = hourBackground(pieces, h, color);
    return (
      <li key={h} className="relative flex items-stretch gap-2 min-h-9 border-t border-border/50 first:border-t-0">
        <span className="w-10 shrink-0 pt-1.5 font-mono text-2xs tabular-nums text-muted-foreground">{pad(h)}</span>
        <span aria-hidden className="w-2 shrink-0 rounded-sm" style={bg ? { background: bg } : undefined} />
        {/* Poza kolejnością Tab: klawiatura ma „Dodaj termin” nad osią, a 14 przystanków zasłaniałoby terminy. */}
        {onAddAt && (
          <Button type="button" variant="ghost" tabIndex={-1} onClick={() => onAddAt(h)} aria-label={`Dodaj termin o ${pad(h)}`} className="group/add absolute inset-y-0 left-12 right-0 h-auto justify-end px-2 py-0 hover:bg-muted/50">
            <Plus className="text-muted-foreground opacity-0 transition-opacity group-hover/add:opacity-100" aria-hidden />
          </Button>
        )}
        <div className={cn("flex-1 min-w-0 py-1 space-y-1.5", onAddAt && "pointer-events-none relative *:pointer-events-auto")}>
          {/* Przerwa jako znacznik z godzinami, nie tylko jaśniejszy pasek (K2.7). */}
          {pieces.filter((p) => !p.work && Math.floor(p.from / 60) === h).map((p) => (
            <span key={`break-${p.from}`} className="block text-2xs italic text-muted-foreground">
              przerwa {clockOf(p.from)}–{clockOf(p.to)}
            </span>
          ))}
          {here.map((occ) => (
            <TimelineItem key={`${occ.noteId}-${occ.at}`} occ={occ} {...itemProps} title={titleOf(occ.noteId)} />
          ))}
        </div>
        {nowMin >= 0 && Math.floor(nowMin / 60) === h && (
          <span
            ref={nowRef}
            aria-hidden
            className="pointer-events-none absolute inset-x-0 flex items-center"
            style={{ top: `${((nowMin % 60) / 60) * 100}%` }}
          >
            <span className="w-10 shrink-0 -translate-y-1/2 pl-0.5 font-mono text-2xs tabular-nums font-medium text-foreground">{clockOf(nowMin)}</span>
            <span className="h-px flex-1 bg-[var(--margin)]" />
          </span>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-2">
      {allDay.length > 0 && (
        <div className="flex flex-wrap items-start gap-2 pb-2 border-b border-dashed border-border/70">
          <span className="w-10 shrink-0 pt-1 text-2xs text-muted-foreground">Cały dzień</span>
          <ul className="flex-1 min-w-0 space-y-1.5">
            {allDay.map((occ) => (
              <li key={`${occ.noteId}-${occ.at}`}>
                <TimelineItem occ={occ} {...itemProps} title={titleOf(occ.noteId)} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <ol aria-label="Oś godzin dnia" className="rounded-field">
        {rows.map((row) => {
          if (row.kind === "hour") return renderHour(row.hour);
          const inside = Array.from({ length: row.to - row.from }, (_, i) => row.from + i);
          const open = inside.some((h) => openHours.has(h));
          const toggle = () => setOpenHours((prev) => {
            const next = new Set(prev);
            for (const h of inside) if (open) next.delete(h); else next.add(h);
            return next;
          });
          return (
            <Fragment key={`free-${row.from}`}>
              <li className="border-t border-border/50 first:border-t-0">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={toggle}
                  aria-expanded={open}
                  className="h-9 w-full justify-start gap-2 px-0 py-0 text-xs font-normal text-muted-foreground coarse:h-11 focus-visible:ring-inset focus-visible:ring-offset-0"
                >
                  <span aria-hidden className="flex w-10 shrink-0 justify-center">
                    <ChevronDown className={cn("transition-transform motion-reduce:transition-none", !open && "-rotate-90")} />
                  </span>
                  {/* Przerywana kreska w miejscu paska zmiany: tu oś jest złożona. */}
                  <span aria-hidden className="flex w-2 shrink-0 justify-center self-stretch py-1.5">
                    <span className="border-l border-dashed border-input" />
                  </span>
                  <span><span className="font-mono tabular-nums">{pad(row.from)}–{pad(row.to)}</span> wolne</span>
                </Button>
              </li>
              {open && inside.map(renderHour)}
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
