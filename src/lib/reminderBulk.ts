import type { Note } from "@/lib/types/note";
import { doneReminderUpdate, reminderFields, snoozeReminderUpdate, snoozeToUpdate, type ReminderFields } from "@/lib/reminderActions";

/** Akcja zbiorcza na terminach zaznaczonych notatek (T3); `at` — „Odłóż do…”. */
export type BulkReminderAction = "done" | "tomorrow9" | "evening" | "clear" | { at: number };

export interface BulkReminderChange {
  note: Note;
  patch: Partial<ReminderFields>;
  /** Stan sprzed zmiany, do jednego wspólnego „Cofnij”. */
  prev: ReminderFields;
}

/** Zmiany dla notatek z terminem; te bez terminu są pomijane. Każda idzie tą samą regułą co akcja przy pojedynczym terminie. */
export function bulkReminderChanges(notes: readonly Note[], action: BulkReminderAction, now: number): BulkReminderChange[] {
  return notes.filter((n) => n.reminder !== null).map((note) => {
    const patch = typeof action === "object" ? snoozeToUpdate(note, action.at, now).patch
      : action === "done" ? doneReminderUpdate(note, now).patch
        : action === "clear" ? { reminder: null, reminderRepeat: "none" as const, reminderRepeatUntil: undefined, reminderBase: undefined }
          : snoozeReminderUpdate(note, action, now).patch;
    return { note, patch, prev: reminderFields(note) };
  });
}
