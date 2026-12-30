import { dayKey } from "@/lib/dayKey";
import { addDays } from "date-fns";
import { dayShifts, dayShiftType, isWorkType, type DayEntry, type ShiftType } from "./model";
import { GRAFIK } from "@/lib/storage/names";

/**
 * Wieczorne przypomnienie o jutrzejszej zmianie. Ustawienie jest na urządzeniu
 * (localStorage), nie w dokumencie Yjs: godzina przypomnienia jest sprawą
 * telefonu, a nie grafiku, i nie ma sensu, żeby drugie urządzenie odpalało to samo.
 */
const EVENING_NUDGE_KEY = GRAFIK.eveningNudge;
/** Dzień (`yyyy-MM-dd`), o którym już przypomniano — raz na jutrzejszy dzień. */
export const EVENING_NUDGED_KEY = GRAFIK.eveningNudged;

export const EVENING_NUDGE_HOURS = [18, 19, 20, 21, 22] as const;

const TIME = /^(\d{1,2}):(\d{2})$/;

const keyOf = (d: Date) => dayKey(d);

type LabelFields = Pick<ShiftType, "kind" | "dayOff" | "name" | "start" | "end">;

/** Zmiana jako tekst: nazwa nieobecności lub dnia wolnego albo nazwa z godzinami. Dzień z dwiema (`dayShiftType`) podaje obie. */
export function shiftLabel(shift: LabelFields & { second?: LabelFields }): string {
  const own = !isWorkType(shift) ? shift.name : `${shift.name} ${shift.start}–${shift.end}`;
  return shift.second ? `${own} i ${shiftLabel(shift.second)}` : own;
}

/** Notatki obu zmian dnia w jednym tekście. */
export const dayShiftNotes = (shifts: readonly { entry: Pick<DayEntry, "note"> }[]): string =>
  shifts.map((s) => s.entry.note?.trim()).filter(Boolean).join(" · ");

export function readEveningNudgeTime(): string | null {
  try {
    const v = localStorage.getItem(EVENING_NUDGE_KEY);
    return v && TIME.test(v) ? v : null;
  } catch { return null; }
}

export function writeEveningNudgeTime(time: string | null): void {
  try {
    if (time) localStorage.setItem(EVENING_NUDGE_KEY, time);
    else localStorage.removeItem(EVENING_NUDGE_KEY);
  } catch { /* brak localStorage — ustawienie nie przetrwa, nic więcej */ }
}

interface EveningNudge {
  /** Dzień, którego dotyczy przypomnienie (`yyyy-MM-dd`). */
  forKey: string;
  title: string;
  description?: string;
}

/**
 * Czy właśnie teraz należy przypomnieć o jutrzejszej zmianie. Zwraca treść albo
 * `null`: wyłączone, jeszcze przed godziną, już przypomniane albo jutro bez zmiany.
 */
export function eveningNudgeFor(
  now: Date,
  time: string | null,
  lastNudgedFor: string | null,
  days: Record<string, DayEntry>,
  typesById: Map<string, ShiftType>,
  second?: Record<string, DayEntry>,
): EveningNudge | null {
  const m = time ? TIME.exec(time) : null;
  if (!m) return null;
  if (now.getHours() * 60 + now.getMinutes() < Number(m[1]) * 60 + Number(m[2])) return null;

  const forKey = keyOf(addDays(now, 1));
  if (lastNudgedFor === forKey) return null;

  const shifts = dayShifts({ days, second }, typesById, forKey);
  const type = dayShiftType(shifts);
  if (!type) return null;
  return {
    forKey,
    title: `Jutro: ${shiftLabel(type)}`,
    description: dayShiftNotes(shifts) || undefined,
  };
}
