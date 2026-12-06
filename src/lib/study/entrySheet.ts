import { useSyncExternalStore } from "react";
import type { JournalDraft } from "./draft";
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
}

/**
 * Formularz edycji zapisanego wpisu — osobno od szkicu nowego wpisu, żeby
 * poprawka starego wpisu nie nadpisała tego, co czeka na zapis. Tylko w pamięci:
 * zamknięcie arkusza bez „Zapisz zmiany” porzuca edycję.
 */
interface JournalEditForm extends Omit<JournalDraft, "at"> {
  id: string;
  at: number;
  site: string;
  resolved: number | null;
}

let state: JournalSheetState = { open: false, topicFirst: false, editing: null };
let editForm: JournalEditForm | null = null;
/** Wpis w chwili otwarcia edycji — baza trójstronnego scalania przy zapisie (W4). */
let editBase: JournalEntry | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(next: JournalSheetState) {
  if (state.open === next.open && state.topicFirst === next.topicFirst && state.editing === next.editing) return;
  state = next;
  emit();
}

/**
 * W1.1: ekran Budowa rejestruje, jaką budowę dać pustemu szkicowi przy otwarciu arkusza („+” w dolnym pasku pokazuje
 * budowę z ekranu). Tylko w chwili otwarcia — wybór w samym arkuszu (nowa nazwa, pusta budowa) nie jest nadpisywany.
 */
let fillSite: (() => void) | null = null;
export function setSheetSiteFiller(fn: (() => void) | null): void { fillSite = fn; }

export const openJournalSheet = (topicFirst = false) => { fillSite?.(); editForm = null; editBase = null; set({ open: true, topicFirst, editing: null }); };
export const closeJournalSheet = () => { editForm = null; editBase = null; set({ open: false, topicFirst: false, editing: null }); };

/** Otwiera arkusz z zapisanym wpisem; lista kontrolna rozwinięta, jeśli wpis ma odhaczone punkty. */
export function openJournalEdit(entry: JournalEntry) {
  editBase = structuredClone(entry);
  editForm = {
    id: entry.id, at: entry.at, kind: entry.kind, topic: entry.topic ?? "", text: entry.text,
    checked: [...entry.checked], images: [...entry.images], captions: { ...(entry.captions ?? {}) }, drawnFrom: { ...(entry.drawnFrom ?? {}) }, recordings: [...(entry.recordings ?? [])], site: entry.site, resolved: entry.resolved ?? null,
    test: entry.test ?? null,
    fittings: entry.fittings ?? [],
    pipes: entry.pipes ?? [],
    stage: entry.stage ?? null,
    geo: entry.geo ?? null,
    ...(entry.dimensions ? { dimensions: structuredClone(entry.dimensions) } : {}),
    ...(entry.level !== undefined ? { level: entry.level } : {}),
    ...(entry.barcode ? { barcode: entry.barcode } : {}),
    ...(entry.summary ? { summary: entry.summary } : {}),
  };
  state = { open: true, topicFirst: entry.checked.length > 0, editing: entry.id };
  emit();
}

export const getJournalEditForm = () => editForm;
export const getJournalEditBase = () => editBase;

/** Zmiana formularza edycji; po zamknięciu arkusza (np. zdjęcie dokończone później) — nic. */
export function patchJournalEditForm(patch: Partial<JournalEditForm>) {
  if (!editForm) return;
  editForm = { ...editForm, ...patch };
  emit();
}

/**
 * Zdjęcia dodane w edycji leżą w `imageStore`, zanim wpis się zapisze — chronione przed odśmiecaniem.
 * Razem z oryginałami narysowanych zdjęć (H0.1), żeby „Cofnij rysunek” miało co przywrócić.
 */
export const journalEditImageRefs = (): string[] =>
  editForm ? [...editForm.images, ...Object.values(editForm.drawnFrom ?? {}), ...editForm.recordings.map((r) => r.hash)] : [];

const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };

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
