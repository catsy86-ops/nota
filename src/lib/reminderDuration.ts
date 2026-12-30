import type { Note } from "@/lib/types/note";

/**
 * Czas trwania terminu (`reminderDuration`, minuty). Opcjonalny: bez niego termin jest punktem w czasie, jak dotąd.
 * Przypomnienie dzwoni zawsze na początek.
 *
 * Pole stoi w `Y.Map` notatki obok `reminderSpec`, nie w nim: starsza wersja przepisuje cały `reminderSpec` przy każdej
 * zmianie terminu i zgubiłaby je, a osobnego klucza nie rusza.
 */

/** Mniej niż doba, żeby godzina końca była jednoznaczna. Peer i plik mogą podać cokolwiek, więc odczyt to sprawdza. */
export const DURATION_MAX_MIN = 1439;

export const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120, 180, 240] as const;

export function isDurationMinutes(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= DURATION_MAX_MIN;
}

/** Czas trwania, który coś znaczy: przy terminie z godziną. „Cały dzień” i notatka bez terminu go nie mają. */
export function durationOf(note: Pick<Note, "reminder" | "reminderAllDay" | "reminderDuration">): number | undefined {
  return note.reminder !== null && note.reminderAllDay !== true && isDurationMinutes(note.reminderDuration) ? note.reminderDuration : undefined;
}

/** „30 min”, „1 h”, „1 h 30 min”. */
export function durationLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

const clock = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Dopisek „–11:30” po godzinie początku; pusty bez czasu trwania. */
export function endSuffix(at: number, duration: number | undefined): string {
  return duration ? `–${clock(at + duration * 60_000)}` : "";
}

/** „10:00” albo „10:00–11:30”. */
export function clockRange(at: number, duration?: number): string {
  return clock(at) + endSuffix(at, duration);
}
