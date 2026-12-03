import { useMemo, useRef, useState } from "react";
import { ChevronDown, Clock3 } from "lucide-react";
import type { Note } from "@/hooks/useNotes";
import { DayTimeline } from "@/components/calendar/DayTimeline";
import { expandOccurrences } from "@/lib/reminderOccurrences";
import { noteListTitle } from "@/lib/noteListTitle";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey, parseDayKey } from "@/lib/week";
import { useShifts } from "@/lib/shifts";
import { dayType, type ShiftType } from "@/lib/shifts/model";
import { carryPieces } from "@/lib/dayTimeline";
import { cn } from "@/lib/utils";
import { cardVariant } from "@/components/ui/card";
import { DZIEN } from "@/lib/storage/names";

/** Stan zwinięcia osi na tym urządzeniu: "1" rozwinięta, "0" zwinięta; brak — domyślnie (telefon zwinięta). */
export const TODAY_TIMELINE_KEY = DZIEN.todayTimeline;

function readOpen(): boolean {
  try {
    const v = localStorage.getItem(TODAY_TIMELINE_KEY);
    if (v === "1" || v === "0") return v === "1";
  } catch { /* brak pamięci — domyślnie */ }
  return typeof window !== "undefined" && !window.matchMedia?.("(max-width: 767px)").matches;
}

/**
 * Dziś 2.4: oś dnia pod kartą zmiany — ta sama `DayTimeline` co w Kalendarzu: pasek zmiany (z nocką z wczoraj),
 * terminy w swoich godzinach i linia „teraz”. Zwijana; stan pamięta urządzenie. Klik w termin otwiera notatkę
 * (przesuwanie terminów jest w Kalendarzu). Ładowana leniwie z `TodayCards`. Pusty dzień (bez zmiany, nocki
 * z wczoraj i terminów w godzinach) jej nie pokazuje — „Wolne. Nic nie czeka.” mówi już to samo.
 */
export function TodayTimeline({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(readOpen);
  const bodyRef = useRef<HTMLDivElement>(null);
  const shifts = useShifts();
  const key = localDayKey();
  // Klucz dnia w zależnościach: o północy oś przelicza się na nowy dzień. Granice dnia liczone z klucza w środku
  // memo, nie z `new Date()` w renderze — inaczej React Compiler nie zachowa memoizacji.
  const occurrences = useMemo(() => {
    const day = parseDayKey(key);
    const start = day.getTime();
    const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
    return expandOccurrences(notes.filter((n) => !n.trashed), start, end);
  }, [notes, key]);
  const shiftOf = (k: string): ShiftType | undefined => {
    const entry = shifts.days[k];
    const base = entry ? shifts.types.find((t) => t.id === entry.type) : undefined;
    return base ? dayType(base, entry) : undefined;
  };
  const prevKey = addDaysToKey(key, -1);
  const shift = shiftOf(key);
  const prevShift = shiftOf(prevKey);
  const titles = useMemo(() => new Map(notes.map((n) => [n.id, noteListTitle(n)])), [notes]);

  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(TODAY_TIMELINE_KEY, o ? "0" : "1"); } catch { /* bez pamięci stan żyje do odświeżenia */ }
      return !o;
    });
  };

  if (!shift && occurrences.length === 0 && carryPieces(prevShift).length === 0) return null;

  return (
    <section aria-label="Oś dnia" data-testid="today-timeline" className={`${cardVariant()} p-4 sm:p-5`}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls="today-timeline-body"
        className="pressable flex w-full items-center justify-between gap-2 text-left coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-field">
        <span className="section-label gap-2"><Clock3 className="size-3.5" aria-hidden />Oś dnia
          <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">{occurrences.length > 0 ? `${occurrences.length} w godzinach` : "bez terminów"}</span>
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && (
        <div id="today-timeline-body" ref={bodyRef} className="mt-3 max-h-96 overflow-y-auto scrollbar-thin">
          <DayTimeline
            showNow
            occurrences={occurrences}
            titleOf={(id) => titles.get(id) ?? ""}
            shift={shift}
            prevShift={prevShift}
            scrollWithin={bodyRef}
            onEdit={(occ) => onOpen(occ.noteId)}
            onMoveByDays={(occ) => onOpen(occ.noteId)}
            onOpenSeriesSource={(occ) => onOpen(occ.noteId)}
          />
        </div>
      )}
    </section>
  );
}
