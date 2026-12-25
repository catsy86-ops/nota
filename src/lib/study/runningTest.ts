import { getJournalDraft, useJournalDraft, type JournalDraft } from "./draft";
import { getEditDrafts, useEditDrafts, type EditDraft } from "./editDraft";
import { isRunning, type PressureTest } from "./pressureTest";

/**
 * Trwająca próba szczelności: w nowym wpisie albo w edycji zapisanego. Start próby zmienia formularz, więc otwarta
 * edycja jest wśród niezapisanych zmian, a po zamknięciu arkusza próba biegnie dalej i jej koniec ma się odezwać.
 */
function pick(draft: JournalDraft, edits: Record<string, EditDraft>): PressureTest | null {
  if (draft.test && isRunning(draft.test)) return draft.test;
  return Object.values(edits).map((d) => d.form.test).find((t) => t && isRunning(t)) ?? null;
}

export const getRunningTest = () => pick(getJournalDraft(), getEditDrafts());
export const useRunningTest = () => pick(useJournalDraft(), useEditDrafts());
