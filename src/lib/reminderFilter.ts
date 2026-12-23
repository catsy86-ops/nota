import type { Note } from "@/lib/types/note";
import { ruleOf } from "@/lib/reminderRepeat";

/** Filtr Terminów (T3): rodzaj terminu i etykieta. Nie jest zapisywany — ukryty termin po powrocie do widoku byłby pułapką. */
export interface ReminderFilter {
  kind: "all" | "series" | "single" | "important";
  label: string | null;
}

export const NO_REMINDER_FILTER: ReminderFilter = { kind: "all", label: null };

/** Czy filtr coś ukrywa. */
export const isFiltering = (f: ReminderFilter): boolean => f.kind !== "all" || f.label !== null;

export function filterReminders(notes: Note[], f: ReminderFilter): Note[] {
  if (!isFiltering(f)) return notes;
  return notes.filter((n) => {
    if (f.label !== null && !n.labels.includes(f.label)) return false;
    if (f.kind === "important") return n.priority === "high";
    if (f.kind === "all") return true;
    return n.reminder !== null && (ruleOf(n).kind !== "none") === (f.kind === "series");
  });
}
