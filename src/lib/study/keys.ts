import { PRACA } from "@/lib/storage/names";
/** Dawny zapis stanu Nauki w localStorage — dziś kopia i źródło jednorazowej migracji (`data.ts`). */
export const STUDY_STORAGE_KEY = PRACA.store;
/** Klucz niezapisanego wpisu do dziennika (`draft.ts`). */
export const JOURNAL_DRAFT_KEY = PRACA.journalDraft;
/** Klucz niezapisanych poprawek zapisanych wpisów (`editDraft.ts`). */
export const JOURNAL_EDITS_KEY = PRACA.journalEdits;
