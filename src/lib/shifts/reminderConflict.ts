import { shiftSpan } from "./time";
import { isWorkType, type ShiftType } from "./model";

/** Minuty od północy czasu lokalnego dla chwili `at`. */
function minutesOf(at: number): number {
  const d = new Date(at);
  return d.getHours() * 60 + d.getMinutes();
}

/** Koniec zmiany zaczynającej się w dniu chwili `at`; po północy wypada następnego dnia. `null` — zmiana nie ma godzin. */
export function shiftEndFor(at: number, shift: ShiftType): Date | null {
  const span = shiftSpan(shift);
  if (!span) return null;
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, span.to);
}

/**
 * Czy przypomnienie wypada w godzinach zmiany tego dnia (K3.4). Liczy się część zmiany zaczynająca się
 * tego dnia; urlop i dzień bez zmiany nie mają godzin, więc nie ma konfliktu.
 * Część nocki z poprzedniego dnia nie jest tu sprawdzana.
 */
export function atWorkingHours(at: number, shift: ShiftType | undefined): boolean {
  if (!shift || !isWorkType(shift)) return false;
  const span = shiftSpan(shift);
  if (!span) return false;
  const m = minutesOf(at);
  return m >= span.from && m < span.to;
}
