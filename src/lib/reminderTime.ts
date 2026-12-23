import { dayKey } from "@/lib/dayKey";
import { addDays, format, isSameDay } from "date-fns";
import { pl } from "date-fns/locale";
import { DZIEN } from "@/lib/storage/names";
/**
 * Składanie terminu przypomnienia z daty i godziny „HH:mm”.
 *
 * Wyciągnięte z `ReminderPicker`, bo dokładnie tego samego potrzebują drugi,
 * zduplikowany picker w `AddNoteBar` oraz kalendarz (klik w dzień daje datę,
 * godzina jest osobnym polem).
 */

/** Godzina domyślna, gdy użytkownik wskazał tylko dzień. */
export const DEFAULT_REMINDER_TIME = "09:00";

/**
 * Domyślna godzina nowego terminu na dany dzień: 09:00, a gdy dziś już minęła —
 * najbliższa pełna godzina (do 23:00). Dzięki temu świeży dialog nie zaczyna od błędu „w przeszłości”.
 */
export function defaultReminderTimeFor(day: Date, now: Date = new Date()): string {
  const sameDay = day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth() && day.getDate() === now.getDate();
  if (!sameDay) return DEFAULT_REMINDER_TIME;
  const [h, m] = DEFAULT_REMINDER_TIME.split(":").map(Number);
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return DEFAULT_REMINDER_TIME;
  const next = Math.min(now.getHours() + 1, 23);
  return `${String(next).padStart(2, "0")}:00`;
}

/**
 * Data + „HH:mm” → timestamp, albo `null` gdy godzina jest niepełna albo nie istnieje tego dnia (zmiana czasu).
 *
 * `null` zamiast rzucania lub `NaN`: `<input type="time">` bywa pusty (da się
 * go wyczyścić), a `new Date().setHours(NaN)` dawało cicho `NaN` zapisywane
 * potem jako termin przypomnienia.
 */
export function composeReminderTimestamp(date: Date, time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  // Dzień zmiany czasu: godziny z przeskoku (np. 02:30) nie istnieją — JS cicho przesunąłby je na 03:30.
  // Zwracamy `null`, żeby okno pokazało, że tej godziny tego dnia nie ma.
  if (d.getHours() !== hours || d.getMinutes() !== minutes) return null;
  const ts = d.getTime();
  return Number.isNaN(ts) ? null : ts;
}

/** Czy termin już minął. `null` (niepełna godzina) nie jest „przeszłością”. */
export function isPastReminder(timestamp: number | null, now: number = Date.now()): boolean {
  return timestamp !== null && timestamp < now;
}

/** Timestamp → wartość dla `<input type="date">`: lokalny dzień `YYYY-MM-DD`. */
export function dayInputValue(timestamp: number): string {
  return dayKey(timestamp);
}

/** Timestamp → wartość dla `<input type="time">`. */
export function toTimeInputValue(timestamp: number): string {
  const d = new Date(timestamp);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Krótki podpis terminu: „dziś, 19:10”, „jutro, 08:00”, dalej „3 paź, 19:10”.
 * Godzina zawsze — także przy „Cały dzień” (stoi na 9:00), żeby data i czas były widoczne wszędzie.
 */
export function formatReminderShort(timestamp: number, now: Date = new Date()): string {
  const d = new Date(timestamp);
  const time = format(d, "HH:mm");
  if (isSameDay(d, now)) return `dziś, ${time}`;
  if (isSameDay(d, addDays(now, 1))) return `jutro, ${time}`;
  if (isSameDay(d, addDays(now, -1))) return `wczoraj, ${time}`;
  return format(d, "d MMM, HH:mm", { locale: pl });
}

/** Kiedy wraca odłożona notatka: „jutro”, „26 gru”, a przy własnej godzinie „jutro, 08:00”. Odłożenie na dzień to północ. */
export function formatSnoozeUntil(timestamp: number, now: Date = new Date()): string {
  return formatReminderShort(timestamp, now).replace(/, 00:00$/, "");
}

/**
 * Ostatnio zapisana godzina terminu (plan FAB, Q2): nowy termin w pickerze zaczyna od niej, a bez
 * historii od 09:00. Per urządzenie; błąd dostępu do `localStorage` = 09:00.
 */
const LAST_TIME_KEY = DZIEN.reminderLastTime;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function readLastReminderTime(): string {
  try {
    const v = localStorage.getItem(LAST_TIME_KEY);
    return v && TIME_PATTERN.test(v) ? v : DEFAULT_REMINDER_TIME;
  } catch {
    return DEFAULT_REMINDER_TIME;
  }
}

export function writeLastReminderTime(time: string): void {
  if (!TIME_PATTERN.test(time)) return;
  try {
    localStorage.setItem(LAST_TIME_KEY, time);
  } catch {
    /* brak localStorage — zostaje 09:00 */
  }
}
