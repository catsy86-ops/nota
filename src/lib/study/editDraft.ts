import { createPersistedStore } from "@/lib/persistedStore";
import type { JournalDraft } from "./draft";
import type { JournalEntry } from "./journalEntry";
import { JOURNAL_EDITS_KEY } from "./keys";

/**
 * Formularz edycji zapisanego wpisu — osobno od szkicu nowego wpisu, żeby poprawka starego wpisu nie nadpisała tego,
 * co czeka na zapis.
 */
export interface JournalEditForm extends Omit<JournalDraft, "at"> {
  id: string;
  at: number;
  site: string;
  resolved: number | null;
  /** Skąd materiał (H1.3). */
  supply?: "site" | "van";
}

/** Niezapisana poprawka wpisu; `base` = wpis z chwili otwarcia, baza trójstronnego scalania przy zapisie (W4). */
export interface EditDraft {
  form: JournalEditForm;
  base: JournalEntry;
  savedAt: number;
}

type EditDrafts = Record<string, EditDraft>;

/** Najstarsze ponad limit wypadają — bez niego poprawki wpisów usuniętych na innym urządzeniu zostałyby na zawsze. */
export const EDIT_DRAFTS_MAX = 20;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Klucz zapisuje tylko ta aplikacja, więc sprawdzany jest kształt; pola wpisu czyści `updateJournalEntry` przy zapisie. */
export function sanitizeEditDrafts(_defaults: EditDrafts, stored: unknown): EditDrafts {
  if (!isObject(stored)) return {};
  const out: EditDrafts = {};
  for (const [id, d] of Object.entries(stored)) {
    if (!isObject(d) || !isObject(d.form) || !isObject(d.base)) continue;
    const f = d.form;
    if (f.id !== id || d.base.id !== id || typeof f.text !== "string" || typeof f.site !== "string" || typeof f.at !== "number") continue;
    if (![f.checked, f.images, f.recordings, f.fittings].every(Array.isArray) || !isObject(f.captions)) continue;
    out[id] = { form: f as unknown as JournalEditForm, base: d.base as unknown as JournalEntry, savedAt: typeof d.savedAt === "number" ? d.savedAt : 0 };
  }
  return out;
}

const store = createPersistedStore<EditDrafts>(JOURNAL_EDITS_KEY, {}, { merge: sanitizeEditDrafts });

export const getEditDraft = (id: string): EditDraft | undefined => store.get()[id];
export const getEditDrafts = () => store.get();
export const useEditDrafts = () => store.use();

export function putEditDraft(draft: EditDraft): void {
  const next = { ...store.get(), [draft.form.id]: draft };
  const ids = Object.keys(next);
  if (ids.length > EDIT_DRAFTS_MAX) {
    ids.sort((a, b) => next[a].savedAt - next[b].savedAt);
    for (const id of ids.slice(0, ids.length - EDIT_DRAFTS_MAX)) delete next[id];
  }
  store.set(next);
}

export function dropEditDraft(id: string): void {
  if (!(id in store.get())) return;
  const next = { ...store.get() };
  delete next[id];
  store.set(next);
}

/** Zdjęcia i nagrania formularza razem z oryginałami narysowanych zdjęć (H0.1), żeby „Cofnij rysunek” miało co przywrócić. */
const formRefs = (f: JournalEditForm): string[] => [...f.images, ...Object.values(f.drawnFrom ?? {}), ...f.recordings.map((r) => r.hash)];

export const editDraftImageRefs = (open: JournalEditForm | null): string[] =>
  [...(open ? formRefs(open) : []), ...Object.values(store.get()).flatMap((d) => formRefs(d.form))];
