import { isWorkType, type DayShiftType, type ShiftType } from "@/lib/shifts/model";
import { shiftEndFor } from "@/lib/shifts/reminderConflict";
import { shiftSpan } from "@/lib/shifts/time";
import { dayKey } from "@/lib/dayKey";

export interface TermConflict {
  shift: ShiftType;
  /** Koniec tej zmiany: „Ustaw po zmianie”. */
  end: Date;
  /** Termin zaczyna się w czasie zmiany, więc przypomnienie zadzwoni w pracy; inaczej tylko na nią zachodzi. */
  ringsAtWork: boolean;
}

/**
 * Zmiana z Grafiku, na którą wypada termin (K3.4), także druga zmiana dnia i nocka rozpoczęta poprzedniego dnia.
 * Bez czasu trwania liczy się sam początek. Z czasem trwania także zmiana, która zaczyna się przed końcem terminu,
 * również następnego dnia, gdy termin przechodzi przez północ.
 */
export function termConflict(at: number, duration: number | undefined, shiftOf: (key: string) => DayShiftType | undefined): TermConflict | null {
  const start = new Date(at);
  for (const offset of duration ? [-1, 0, 1] : [-1, 0]) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    const own = shiftOf(dayKey(day));
    for (const shift of [own, own?.second]) {
      if (!shift || !isWorkType(shift)) continue;
      const span = shiftSpan(shift);
      const end = shiftEndFor(day.getTime(), shift);
      if (!span || !end) continue;
      const from = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, span.from).getTime();
      const ringsAtWork = at >= from && at < end.getTime();
      if (ringsAtWork || (duration && at < end.getTime() && at + duration * 60_000 > from)) return { shift, end, ringsAtWork };
    }
  }
  return null;
}
