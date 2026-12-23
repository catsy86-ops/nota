import { EXERCISE_LABEL } from "@/lib/exerciseLabel";
import { nextReminderAt } from "@/lib/timeOfDay";
import type { Note, NoteColor } from "@/lib/types/note";
import type { Supplement, SupplementWhen } from "./model";
import { addSupplement, removeSupplement, restoreSupplement, supplementTakeDeps, updateSupplement } from "./store";
import { setTaken } from "./takeFlow";

/**
 * CW4: odżywka razem z jej notatką-przypomnieniem — dodanie, edycja, usunięcie i odhaczenie. Magazyn (`store.ts`) zna
 * tylko odżywki; tutaj pilnujemy, żeby po żadnej z tych akcji nie została osierocona notatka.
 */

/** Domyślna godzina przypomnienia dla pory dnia (edytowalna w formularzu). */
export const SUPPLEMENT_DEFAULT_TIME: Record<SupplementWhen, string> = { rano: "07:30", w_ciagu_dnia: "12:00", wieczorem: "20:00" };

/** Akcje notatek potrzebne odżywkom (w widoku z `useNotesContext`). */
export interface SupplementNotes {
  addNote(title: string, content: string, color?: NoteColor, labels?: string[], reminder?: number | null): string;
  updateNote(id: string, updates: Partial<Pick<Note, "title" | "reminder" | "reminderRepeat">>): void;
  trashNote(id: string): void;
  restoreFromTrash(id: string): void;
  /** Lista notatek (do odhaczenia); w testach może jej nie być. */
  notes?: Note[];
}

export interface SupplementInput {
  name: string;
  dose: string;
  when: SupplementWhen;
  /** Pusta wartość = bez przypomnienia. */
  remindAt?: string;
}

const reminderTitle = (name: string, dose: string) => (dose.trim() ? `${name.trim()} — ${dose.trim()}` : name.trim());

/** Notatka z dziennym powtarzaniem (system Przypomnień); zwraca jej id. */
function addReminderNote(notes: SupplementNotes, input: SupplementInput, remindAt: string): string {
  const id = notes.addNote(reminderTitle(input.name, input.dose), "Odżywka — przypomnienie codzienne. Odhacz ją w dziale Ćwiczenia.", "default", [EXERCISE_LABEL], nextReminderAt(remindAt, Date.now()));
  notes.updateNote(id, { reminderRepeat: "daily" });
  return id;
}

/** Dodaje odżywkę; id notatki-przypomnienia zapisuje w odżywce, żeby jej usunięcie mogło sprzątnąć przypomnienie. */
export function createSupplement(notes: SupplementNotes, input: SupplementInput): Supplement | null {
  if (!input.name.trim()) return null;
  const reminderNoteId = input.remindAt ? addReminderNote(notes, input, input.remindAt) : undefined;
  const s = addSupplement({ ...input, name: input.name.trim(), reminderNoteId });
  // Zapis odrzucony (np. pełna lista): przypomnienie nie może zostać osierocone.
  if (!s && reminderNoteId) notes.trashNote(reminderNoteId);
  return s;
}

/**
 * 2.3 / C1.4: „Wziąłem” na dziś zamyka dzisiejsze wystąpienie przypomnienia odżywki — notatka przechodzi do następnego
 * dnia (jak „Gotowe” w Terminach), w tej samej transakcji co odhaczenie (`takeFlow.setTaken`).
 */
export function takeSupplement(notes: SupplementNotes, s: Supplement, on: boolean, day: string): void {
  setTaken(supplementTakeDeps({ getNote: (id) => notes.notes?.find((n) => n.id === id), updateNote: notes.updateNote }), s, day, on);
}

/**
 * 2.6: zmiana nazwy, dawki, pory i godziny przypomnienia. Gdy godzina się nie zmienia, notatka-przypomnienie dostaje
 * tylko nowy tytuł; gdy się zmienia (albo przypomnienie jest włączane/wyłączane), stara notatka idzie do kosza,
 * a nowa powstaje z nową godziną — tak samo jak przy treningu.
 *
 * Zwraca „Cofnij” (B2.11 planu końcowego): przywraca poprzednie pola, wyrzuca nowo założone przypomnienie i przywraca
 * stare z kosza (albo jego tytuł). `null` — nic nie zapisano.
 */
export function editSupplement(notes: SupplementNotes, s: Supplement, input: SupplementInput): (() => void) | null {
  if (!input.name.trim()) return null;
  const remindAt = input.remindAt || undefined;
  const moved = remindAt !== s.remindAt;
  const created = moved && remindAt ? addReminderNote(notes, input, remindAt) : undefined;
  const next = updateSupplement(s.id, { ...input, remindAt, reminderNoteId: moved ? created : s.reminderNoteId });
  if (!next) {
    if (created) notes.trashNote(created);
    return null;
  }
  const trashedOld = moved ? s.reminderNoteId : undefined;
  const renamed = moved ? undefined : s.reminderNoteId;
  if (trashedOld) notes.trashNote(trashedOld);
  if (renamed) notes.updateNote(renamed, { title: reminderTitle(input.name, input.dose) });
  return () => {
    updateSupplement(s.id, { name: s.name, dose: s.dose, when: s.when, remindAt: s.remindAt, reminderNoteId: s.reminderNoteId });
    if (created) notes.trashNote(created);
    if (trashedOld) notes.restoreFromTrash(trashedOld);
    if (renamed) notes.updateNote(renamed, { title: reminderTitle(s.name, s.dose) });
  };
}

/**
 * Usuwa odżywkę i jej przypomnienie (do kosza). Zwraca „Cofnij”: wraca odżywka i przypomnienie z kosza; odhaczeń
 * nie przywracamy (patrz `restoreSupplement`). `null` — odżywki już nie było.
 */
export function deleteSupplement(notes: SupplementNotes, s: Supplement): (() => void) | null {
  const prev = removeSupplement(s.id);
  if (!prev) return null;
  if (prev.reminderNoteId) notes.trashNote(prev.reminderNoteId);
  return () => {
    restoreSupplement(prev);
    if (prev.reminderNoteId) notes.restoreFromTrash(prev.reminderNoteId);
  };
}
