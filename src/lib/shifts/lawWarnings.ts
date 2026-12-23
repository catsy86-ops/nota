import { dayKey } from "@/lib/dayKey";
import type { ShiftData } from "./model";
import { shiftSpansMs, yearOvertimeMinutes } from "./summary";

/**
 * Ostrzeżenia Kodeksu pracy, które patrzą dalej niż jeden miesiąc (K3): wolna niedziela i roczny limit nadgodzin.
 * Tylko podpowiedź z tego, co jest w Grafiku — nie zna regulaminu pracy ani umowy.
 */

/** Co najmniej jedna wolna niedziela na tyle tygodni (art. 151¹² KP). */
const SUNDAY_WEEKS = 4;

/**
 * Niedziele miesiąca, które są czwartą (albo dalszą) przepracowaną z rzędu. Niedziela trwa od `sundayFrom` do tej samej
 * godziny w poniedziałek (art. 151¹⁰ KP), więc nocka z soboty do 6:00 jej nie zajmuje.
 */
export function sundaysWithoutBreak(data: ShiftData, year: number, month: number): string[] {
  const spans = shiftSpansMs(data);
  const worked = (sunday: Date): boolean => {
    const from = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate(), data.sundayFrom).getTime();
    const to = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 1, data.sundayFrom).getTime();
    return spans.some((s) => s.start < to && s.end > from);
  };
  const out: string[] = [];
  const first = new Date(year, month, 1);
  for (let d = new Date(year, month, 1 + ((7 - first.getDay()) % 7)); d.getMonth() === month; d = new Date(year, month, d.getDate() + 7)) {
    const run = Array.from({ length: SUNDAY_WEEKS }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7 * i));
    if (run.every(worked)) out.push(dayKey(d));
  }
  return out;
}

/** Roczny limit nadgodzin ze szczególnych potrzeb pracodawcy: 150 h (art. 151 § 3 KP); regulamin może podać inny. */
const YEAR_OVERTIME_LIMIT_MIN = 150 * 60;
/** Od tylu minut mówimy, że limit jest blisko (80%). */
const YEAR_OVERTIME_NEAR_MIN = YEAR_OVERTIME_LIMIT_MIN * 0.8;

/** Nadgodziny od stycznia do `month` włącznie, gdy są blisko limitu albo ponad nim; inaczej `null`. */
export function yearOvertimeWarning(data: ShiftData, year: number, month: number): { minutes: number; over: boolean } | null {
  const minutes = yearOvertimeMinutes(data, year, month);
  if (minutes < YEAR_OVERTIME_NEAR_MIN) return null;
  return { minutes, over: minutes > YEAR_OVERTIME_LIMIT_MIN };
}
