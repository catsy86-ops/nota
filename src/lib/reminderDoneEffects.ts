import type { Note } from "@/lib/types/note";

/**
 * Skutki „Gotowe” w działach (spłata długu, odżywka) i historia „Zrobione” — z każdego miejsca, które odhacza termin.
 * Podaj notatkę **sprzed** odhaczenia, wołaj po zapisaniu łatki. Zwraca „Cofnij”, które działa też, zanim dział się doładuje.
 */
export function runDoneEffects(note: Note): () => void {
  const effects = import("@/lib/reminderDoneHooks")
    .then((m) => m.afterReminderDone(note, note.reminderBase ?? note.reminder ?? Date.now()))
    .catch(() => undefined);
  return () => void effects.then((undo) => undo?.());
}
