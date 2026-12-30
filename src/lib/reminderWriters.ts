import type { Note, NoteColor } from "@/lib/types/note";
import { repeatUpdate, toRule, type RepeatInput } from "@/lib/reminderRepeat";

type AddNote = (title: string, content: string, color?: NoteColor, labels?: string[], reminder?: number | null) => string;
type UpdateNote = (id: string, patch: Partial<Note>) => void;

/** Zwraca id nowej notatki (do pliku kalendarza). `until` — koniec serii, `undefined` = bez końca; `lead` — „Wcześniej” w minutach, `null` = bez niego; `duration` — czas trwania w minutach, tak samo. */
export type CreateReminder = (title: string, reminder: number, repeat: RepeatInput, allDay: boolean, until?: number, lead?: number | null, duration?: number | null) => string;
/** `base` — termin serii przy odłożonym wystąpieniu. */
export type AttachReminder = (id: string, reminder: number, repeat: RepeatInput, allDay: boolean, base: number | undefined, until?: number, lead?: number | null, duration?: number | null) => void;
/**
 * `reminderDay` podany = przesunięcie w obrębie serii (bez zmiany jej dnia); brak = nowy termin.
 * `reminderBase` — termin serii przy odłożonym wystąpieniu (`undefined` = zwykły termin, czyści odłożenie).
 * `until` — koniec serii; każde wywołanie podaje go jawnie (ruch, pominięcie, cofnięcie zachowują stary), bo `undefined` czyści.
 * `lead` — „Wcześniej”: `undefined` zostawia, jak jest (przesunięcie w Kalendarzu), `null` zdejmuje. `duration` (czas trwania) tak samo.
 */
export type SetReminder = (id: string, reminder: number | null, repeat: RepeatInput, reminderDay?: number, reminderBase?: number, reminderAllDay?: boolean, until?: number, lead?: number | null, duration?: number | null) => void;

/**
 * Zapis terminów wspólny dla Terminów (dialog „Nowy termin”) i Kalendarza — wcześniej dwie równoważne kopie w `Index`.
 * `addNote` nie przyjmuje powtarzania, więc serię dostawiamy patchem po utworzeniu.
 */
export function reminderWriters(addNote: AddNote, updateNote: UpdateNote, color: NoteColor) {
  const createReminderNote = (title: string, reminder: number, repeat: RepeatInput, allDay: boolean, until?: number, lead?: number | null, duration?: number | null) => {
    const id = addNote(title, "", color, [], reminder);
    const repeats = toRule(repeat).kind !== "none";
    if (repeats || allDay || lead || duration) updateNote(id, { ...repeatUpdate(repeat), ...(repeats && until !== undefined ? { reminderRepeatUntil: until } : {}), ...(allDay ? { reminderAllDay: true } : {}), ...(lead ? { reminderLead: lead } : {}), ...(duration ? { reminderDuration: duration } : {}) });
    return id;
  };
  // Koniec serii idzie z wywołania (K0.4). Bez powtarzania czyścimy go, żeby nie wrócił przy następnej serii.
  const setReminder: SetReminder = (id, reminder, repeat, reminderDay, reminderBase, reminderAllDay, until, lead, duration) =>
    updateNote(id, { reminder, ...repeatUpdate(repeat), reminderRepeatUntil: toRule(repeat).kind === "none" ? undefined : until, ...(reminderDay === undefined ? {} : { reminderDay }), reminderBase, reminderAllDay: reminderAllDay === true ? true : undefined, ...(lead === undefined ? {} : { reminderLead: lead ?? undefined }), ...(duration === undefined ? {} : { reminderDuration: duration ?? undefined }) });
  const attachReminder: AttachReminder = (id, reminder, repeat, allDay, base, until, lead, duration) =>
    setReminder(id, reminder, repeat, undefined, base, allDay, until, lead, duration);
  return { createReminderNote, setReminder, attachReminder };
}
