import { getJournalDraft, useJournalDraft, type JournalDraft } from "./draft";
import { getEditDrafts, useEditDrafts, type EditDraft } from "./editDraft";
import { getParkedTests, useParkedTests, type ParkedTest } from "./parkedTests";
import { isRunning, type PressureTest } from "./pressureTest";

/**
 * Trwające próby szczelności: odłożone (`parkedTests.ts`), w nowym wpisie albo w edycji zapisanego. Start próby zmienia formularz, więc otwarta
 * edycja jest wśród niezapisanych zmian, a po zamknięciu arkusza próba biegnie dalej i jej koniec ma się odezwać.
 */
function pick(parked: readonly ParkedTest[], draft: JournalDraft, edits: Record<string, EditDraft>): PressureTest[] {
  return [...parked.map((p) => p.test), draft.test, ...Object.values(edits).map((d) => d.form.test)].filter((t): t is PressureTest => !!t && isRunning(t));
}

export const getRunningTests = () => pick(getParkedTests(), getJournalDraft(), getEditDrafts());
export const useRunningTests = () => pick(useParkedTests(), useJournalDraft(), useEditDrafts());
