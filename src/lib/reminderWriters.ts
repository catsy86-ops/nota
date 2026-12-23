import type { Note, NoteColor } from "@/lib/types/note";
import { repeatUpdate, toRule, type RepeatInput } from "@/lib/reminderRepeat";

type AddNote = (title: string, content: string, color?: NoteColor, labels?: string[], reminder?: number | null) => string;
type UpdateNote = (id: string, patch: Partial<Note>) => void;

/**
 * Zapis terminów wspólny dla Terminów (dialog „Nowy termin”) i Kalendarza — wcześniej dwie równoważne kopie w `Index`.
 * `addNote` nie przyjmuje powtarzania, więc serię dostawiamy patchem po utworzeniu.
 */
export function reminderWriters(addNote: AddNote, updateNote: UpdateNote, color: NoteColor) {
  const createReminderNote = (title: string, reminder: number, repeat: RepeatInput, allDay: boolean, until?: number, lead?: number | null) => {
    const id = addNote(title, "", color, [], reminder);
    const repeats = toRule(repeat).kind !== "none";
    if (repeats || allDay || lead) updateNote(id, { ...repeatUpdate(repeat), ...(repeats && until !== undefined ? { reminderRepeatUntil: until } : {}), ...(allDay ? { reminderAllDay: true } : {}), ...(lead ? { reminderLead: lead } : {}) });
    return id;
  };
  // „Wcześniej” (T1): `undefined` zostawia zapisany sygnał (przesunięcie w Kalendarzu), `null` go zdejmuje.
  // Koniec serii idzie z wywołania (K0.4). Bez powtarzania czyścimy go, żeby nie wrócił przy następnej serii.
  const setReminder = (id: string, reminder: number | null, repeat: RepeatInput, reminderDay?: number, reminderBase?: number, reminderAllDay?: boolean, until?: number, lead?: number | null) =>
    updateNote(id, { reminder, ...repeatUpdate(repeat), reminderRepeatUntil: toRule(repeat).kind === "none" ? undefined : until, ...(reminderDay === undefined ? {} : { reminderDay }), reminderBase, reminderAllDay: reminderAllDay === true ? true : undefined, ...(lead === undefined ? {} : { reminderLead: lead ?? undefined }) });
  const attachReminder = (id: string, reminder: number, repeat: RepeatInput, allDay: boolean, base: number | undefined, until?: number, lead?: number | null) =>
    setReminder(id, reminder, repeat, undefined, base, allDay, until, lead);
  return { createReminderNote, setReminder, attachReminder };
}
