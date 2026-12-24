import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { pluralPl } from "@/lib/plural";
import { shiftLabel } from "@/lib/shifts/eveningNudge";
import { isWorkType, type ShiftType } from "@/lib/shifts/model";

/** Komórka dnia w siatce Kalendarza — czysta logika: opis dla czytnika i pasek zmiany z Grafiku. */

interface DayCellFacts {
  day: Date;
  today: boolean;
  holiday?: string;
  /** Zmiana z Grafiku; brak także wtedy, gdy warstwa „Grafik” jest wyłączona. */
  shift?: ShiftType;
  /** Podsumowanie Pracy („2 wizyty, 1 dostawa”). */
  work?: string | null;
  /** Liczba terminów. */
  terms: number;
}

/** Pełny opis dnia: jedyne miejsce, z którego czytnik ekranu zna nazwę zmiany (pasek i skrót są `aria-hidden`). */
export function dayCellLabel({ day, today, holiday, shift, work, terms }: DayCellFacts): string {
  return [
    format(day, "EEEE, d MMMM yyyy", { locale: pl }),
    today && "dziś",
    holiday,
    shift && `zmiana: ${shiftLabel(shift)}`,
    work,
    terms === 0 ? "brak terminów" : `${terms} ${pluralPl(terms, ["termin", "terminy", "terminów"])}`,
  ].filter(Boolean).join(", ");
}

/**
 * Pasek zmiany na dole dnia (2.11): praca to pełna kreska, urlop, zwolnienie i dzień wolny — przerywana.
 * Różnica jest w kształcie, więc „pracuję / nie pracuję” widać bez rozróżniania kolorów.
 */
export function shiftBarBackground(shift: Pick<ShiftType, "color" | "kind" | "dayOff">): string {
  return isWorkType(shift) ? shift.color : `repeating-linear-gradient(90deg, ${shift.color} 0 6px, transparent 6px 10px)`;
}
