import { createPersistedStore } from "@/lib/persistedStore";
import { DZIEN } from "@/lib/storage/names";
import type { Note } from "@/lib/types/note";

/**
 * Historia „Zrobione” w Terminach (T4, wzorzec Things Logbook). Tylko na tym urządzeniu i bez tytułów: wpis trzyma id
 * notatki, więc tytuł notatki prywatnej ani usuniętej nie zostaje w `localStorage`.
 */
export interface DoneEntry {
  noteId: string;
  /** Termin, który odhaczono. */
  due: number;
  /** Kiedy stuknięto „Gotowe”. */
  at: number;
}

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX = 300;

const fresh = (list: readonly DoneEntry[], now: number) => list.filter((e) => now - e.at < KEEP_MS).slice(0, MAX);

export const reminderDoneStore = createPersistedStore<DoneEntry[]>(DZIEN.reminderDone, [], {
  merge: (defaults, stored) => (Array.isArray(stored)
    ? stored.filter((e): e is DoneEntry => !!e && typeof e.noteId === "string" && Number.isFinite(e.due) && Number.isFinite(e.at)).slice(0, MAX)
    : defaults),
});

/** Dopisuje odhaczony termin (najnowszy pierwszy) i zwraca cofnięcie tego jednego wpisu. */
export function recordDone(noteId: string, due: number, now: number = Date.now()): () => void {
  const entry: DoneEntry = { noteId, due, at: now };
  reminderDoneStore.set(fresh([entry, ...reminderDoneStore.get()], now));
  return () => reminderDoneStore.set(reminderDoneStore.get().filter((e) => !(e.noteId === noteId && e.due === due && e.at === now)));
}

/** Wpisy z ostatnich 30 dni razem z notatką; usunięte notatki i te w koszu odpadają. */
export function doneRows(entries: readonly DoneEntry[], notes: readonly Note[], now: number): { entry: DoneEntry; note: Note }[] {
  const byId = new Map(notes.filter((n) => !n.trashed).map((n) => [n.id, n]));
  return fresh(entries, now).flatMap((entry) => { const note = byId.get(entry.noteId); return note ? [{ entry, note }] : []; });
}
