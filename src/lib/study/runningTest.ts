import { getJournalDraft, useJournalDraft, type JournalDraft } from "./draft";
import { getEditDrafts, useEditDrafts, type EditDraft } from "./editDraft";
import { getParkedTests, useParkedTests, type ParkedTest } from "./parkedTests";
import { isRunning, runEndsAt, type PressureTest } from "./pressureTest";

/**
 * Trwające próby szczelności: odłożone (`parkedTests.ts`), w nowym wpisie albo w edycji zapisanego. Start próby zmienia formularz, więc otwarta
 * edycja jest wśród niezapisanych zmian, a po zamknięciu arkusza próba biegnie dalej i jej koniec ma się odezwać.
 */
function pick(parked: readonly ParkedTest[], draft: JournalDraft, edits: Record<string, EditDraft>): PressureTest[] {
  return [...parked.map((p) => p.test), draft.test, ...Object.values(edits).map((d) => d.form.test)].filter((t): t is PressureTest => !!t && isRunning(t));
}

export const getRunningTests = () => pick(getParkedTests(), getJournalDraft(), getEditDrafts());
export const useRunningTests = () => pick(useParkedTests(), useJournalDraft(), useEditDrafts());

/** Próba, której koniec jest najbliżej przed nami — tę zgłasza powiadomienie przy zamkniętej aplikacji. */
export function nextRunningTest(tests: readonly PressureTest[], now: number): PressureTest | null {
  const end = (t: PressureTest) => runEndsAt(t) ?? 0;
  return tests.filter((t) => end(t) > now).sort((a, b) => end(a) - end(b))[0] ?? null;
}
