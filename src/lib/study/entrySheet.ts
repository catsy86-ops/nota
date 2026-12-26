import { useSyncExternalStore } from "react";
import { dropEditDraft, editDraftImageRefs, getEditDraft, putEditDraft, type JournalEditForm } from "./editDraft";
import type { JournalEntry } from "./journalEntry";

/**
 * Czy arkusz „Wpis z budowy” jest otwarty. Poza komponentem, bo otwierają go
 * miejsca spoza dziennika: „+” w dolnym pasku na /nauka, skrót z ekranu
 * głównego (`/nauka?wpis=1`) i „Wpis z budowy” z karty tematu. Bez materiału
 * do nauki — dolny pasek jest w głównej paczce.
 */
interface JournalSheetState {
  open: boolean;
  /** Otwarty z karty tematu: temat i jego lista kontrolna od razu rozwinięte. */
  topicFirst: boolean;
  /** Edytowany wpis; `null` = nowy wpis ze szkicu. */
  editing: string | null;
  /** Edycja otwarta z niezapisanymi zmianami z poprzedniego razu. */
  restored: boolean;
}

let state: JournalSheetState = { open: false, topicFirst: false, editing: null, restored: false };
let editForm: JournalEditForm | null = null;
/** Wpis w chwili otwarcia edycji — baza trójstronnego scalania przy zapisie (W4). */
let editBase: JournalEntry | null = null;
/** Edycja zamknięta przed chwilą: zdjęcie dokończone już po zamknięciu trafia do niezapisanych zmian tego wpisu. */
const lastClosed = new Map<string, { form: JournalEditForm; base: JournalEntry }>();
/** Tyle zamkniętych edycji pamiętamy: zdjęcie obrabia się kilka sekund, więc wystarczy parę ostatnich. */
const CLOSED_MAX = 5;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(next: JournalSheetState) {
  if (state.open === next.open && state.topicFirst === next.topicFirst && state.editing === next.editing && state.restored === next.restored) return;
  state = next;
  emit();
}

/**
 * W1.1: ekran Budowa rejestruje, jaką budowę dać pustemu szkicowi przy otwarciu arkusza („+” w dolnym pasku pokazuje
 * budowę z ekranu). Tylko w chwili otwarcia — wybór w samym arkuszu (nowa nazwa, pusta budowa) nie jest nadpisywany.
 */
let fillSite: (() => void) | null = null;
export function setSheetSiteFiller(fn: (() => void) | null): void { fillSite = fn; }

/** Zamyka formularz edycji; niezapisane zmiany są już w `editDraft.ts` (zapis przy każdej zmianie). */
function leaveEdit() {
  if (editForm && editBase) {
    lastClosed.delete(editForm.id);
    lastClosed.set(editForm.id, { form: editForm, base: editBase });
    if (lastClosed.size > CLOSED_MAX) lastClosed.delete(lastClosed.keys().next().value!);
  }
  editForm = null;
  editBase = null;
}

export const openJournalSheet = (topicFirst = false) => { fillSite?.(); leaveEdit(); set({ open: true, topicFirst, editing: null, restored: false }); };
export const closeJournalSheet = () => { leaveEdit(); set({ open: false, topicFirst: false, editing: null, restored: false }); };

const formOf = (entry: JournalEntry): JournalEditForm => ({
  id: entry.id, at: entry.at, kind: entry.kind, topic: entry.topic ?? "", text: entry.text,
  checked: [...entry.checked], images: [...entry.images], captions: { ...(entry.captions ?? {}) }, drawnFrom: { ...(entry.drawnFrom ?? {}) }, recordings: [...(entry.recordings ?? [])], site: entry.site, resolved: entry.resolved ?? null, supply: entry.supply ?? "van",
  test: entry.test ?? null,
  fittings: entry.fittings ?? [],
  pipes: entry.pipes ?? [],
  stage: entry.stage ?? null,
  geo: entry.geo ?? null,
  ...(entry.dimensions ? { dimensions: structuredClone(entry.dimensions) } : {}),
  ...(entry.level !== undefined ? { level: entry.level } : {}),
  ...(entry.barcode ? { barcode: entry.barcode } : {}),
  ...(entry.summary ? { summary: entry.summary } : {}),
});

/**
 * Otwiera arkusz z zapisanym wpisem; lista kontrolna rozwinięta, jeśli wpis ma odhaczone punkty. Niezapisane zmiany
 * z poprzedniego razu wracają razem ze swoją bazą, więc zapis scala je z tym, co wpis dostał w międzyczasie.
 */
export function openJournalEdit(entry: JournalEntry) {
  leaveEdit();
  const kept = getEditDraft(entry.id);
  editBase = kept?.base ?? structuredClone(entry);
  editForm = kept?.form ?? formOf(entry);
  state = { open: true, topicFirst: editForm.checked.length > 0, editing: entry.id, restored: !!kept };
  emit();
}

/** Formularz otwartej edycji; z `id` także zamkniętej przed chwilą albo czekającej na dokończenie. */
export function getJournalEditForm(id?: string): JournalEditForm | null {
  if (id === undefined || editForm?.id === id) return editForm;
  return getEditDraft(id)?.form ?? lastClosed.get(id)?.form ?? null;
}
export const getJournalEditBase = () => editBase;

/** Zmiana różna od wpisu sprzed edycji czeka w pamięci telefonu; powrót do pierwotnej treści ją usuwa. */
function keep(form: JournalEditForm, base: JournalEntry) {
  if (JSON.stringify(form) === JSON.stringify(formOf(base))) dropEditDraft(form.id);
  else putEditDraft({ form, base, savedAt: Date.now() });
}

/**
 * Zmiana formularza edycji, zapisywana od razu: zamknięcie arkusza ani ubicie aplikacji przez telefon jej nie gubi.
 * Z `id` działa też po zamknięciu (zdjęcie dokończone później); po zapisaniu albo porzuceniu edycji — nic.
 */
export function patchJournalEditForm(patch: Partial<JournalEditForm>, id?: string) {
  if (editForm && editBase && (id === undefined || editForm.id === id)) {
    editForm = { ...editForm, ...patch };
    keep(editForm, editBase);
    emit();
    return;
  }
  if (id === undefined) return;
  const target = getEditDraft(id) ?? lastClosed.get(id);
  if (target) keep({ ...target.form, ...patch }, target.base);
}

/** Koniec edycji po zapisie, usunięciu wpisu albo „Odrzuć zmiany”: nic nie czeka na dokończenie. */
export function discardJournalEdit(id: string) {
  dropEditDraft(id);
  lastClosed.delete(id);
  if (editForm?.id === id) { editForm = null; editBase = null; }
}

/** Zdjęcia dodane w edycji leżą w `imageStore`, zanim wpis się zapisze — chronione przed odśmiecaniem. */
export const journalEditImageRefs = (): string[] => editDraftImageRefs(editForm);

const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };

/** Arkusz nowego wpisu jest otwarty (nie edycja zapisanego). */
export const isNewEntryOpen = () => state.open && !state.editing;
export const useJournalSheet = () => useSyncExternalStore(subscribe, () => state);
export const useJournalEditForm = () => useSyncExternalStore(subscribe, () => editForm);

/** Parametr adresu ze skrótu PWA „Wpis z budowy” (`/nauka?wpis=1`). */
export const JOURNAL_ENTRY_PARAM = "wpis";

/** Parametr razem z `wpis`: `?wpis=1&glos=1` od razu startuje dyktowanie w arkuszu (U5). */
export const JOURNAL_VOICE_PARAM = "glos";

let voiceRequested = false;

/** Zaznacza, że następne otwarcie arkusza ma włączyć dyktowanie. */
export function requestVoiceOnOpen() { voiceRequested = true; }

/** Odczytuje i zeruje żądanie dyktowania (jednorazowe, żeby kolejne otwarcie nie nagrywało samo). */
export function takeVoiceRequest(): boolean {
  const v = voiceRequested;
  voiceRequested = false;
  return v;
}

/** Id wpisu dodanego przed chwilą (podświetlenie na osi czasu); czytane przy montażu wiersza. */
let freshEntryId: string | null = null;

/** Zapis przez funkcję modułu — komponent nie modyfikuje wartości spoza siebie (react-hooks/immutability). */
export function markFreshEntry(id: string): void {
  freshEntryId = id;
}

export function isFreshEntry(id: string): boolean {
  return freshEntryId === id;
}

/** Parametr adresu ze skrótu PWA „Zdjęcie na budowę" (`/praca?zdjecie=1`). */
export const JOURNAL_PHOTO_PARAM = "zdjecie";

/** Parametr adresu ze skrótu PWA „Brak materiału" (`/praca?sekcja=material`): otwiera kartę w konkretnym segmencie. */
export const CARD_SECTION_PARAM = "sekcja";
