import { JOURNAL_KINDS, JOURNAL_MAX_TEXT, type JournalEntry, type JournalKind } from "./journalEntry";

/**
 * P2.3 Historia zmian wpisu. Poprawka wpisu starszego niż 24 h (PB-4: literówki z tego samego dnia nie zaśmiecają
 * historii) zapisuje poprzednią wersję: treść, rodzaj, datę wpisu i autora. Najwyżej 5 wersji na wpis — starsze wypadają.
 *
 * Wersje leżą w osobnej mapie `studyEntryVersions` pod kluczem `wpis␁czas zapisu`, nie w polu wpisu: tekst do 2000 znaków
 * nie mieści się w limicie nieznanych pól (512 B, `pickExtra`), więc starsza wersja aplikacji zgubiłaby historię przy
 * każdej edycji. Osobnej mapy starsza wersja nie rusza. Klucz na wersję — dwa telefony poprawiające ten sam wpis
 * dopisują dwie wersje zamiast nadpisywać jedną.
 */

export interface EntryVersion {
  entryId: string;
  /** Kiedy tę wersję zastąpiono (ms) — część klucza. */
  savedAt: number;
  text: string;
  kind: JournalKind;
  /** Data wpisu w tej wersji. */
  at: number;
  by?: string;
}

export const ENTRY_VERSIONS_MAX = 5;
export const VERSION_AFTER_MS = 24 * 60 * 60 * 1000;
const SEP = "\u0001";
const BY_MAX = 60;

export const versionKey = (entryId: string, savedAt: number) => `${entryId}${SEP}${savedAt}`;

const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

/** Wartość z mapy → wersja albo `null` (klucz i treść muszą się zgadzać). */
export function cleanVersion(key: string, raw: unknown): EntryVersion | null {
  const [entryId, saved] = key.split(SEP);
  const savedAt = time(Number(saved));
  const v = raw as Partial<EntryVersion> | null;
  if (!entryId || savedAt === undefined || !v || typeof v !== "object") return null;
  const at = time(v.at);
  if (typeof v.text !== "string" || at === undefined) return null;
  const kind = JOURNAL_KINDS.includes(v.kind as JournalKind) ? v.kind as JournalKind : "ok";
  const by = typeof v.by === "string" && v.by.trim() ? v.by.trim().slice(0, BY_MAX) : undefined;
  return { entryId, savedAt, text: v.text.slice(0, JOURNAL_MAX_TEXT), kind, at, ...(by ? { by } : {}) };
}

/** Wartość do zapisu w mapie (bez pól z klucza). */
export const storedVersion = (v: EntryVersion) => ({ text: v.text, kind: v.kind, at: v.at, ...(v.by ? { by: v.by } : {}) });

/**
 * Poprzednia wersja do zapisania przy poprawce albo `null`: zmieniła się treść, rodzaj albo data wpisu, a wpis zapisano
 * co najmniej 24 h temu (`added`, a przy starych wpisach — `at`).
 */
export function versionBeforeEdit(prev: JournalEntry | undefined, next: Pick<JournalEntry, "text" | "kind" | "at">, now: number): EntryVersion | null {
  if (!prev) return null;
  if (prev.text === next.text && prev.kind === next.kind && prev.at === next.at) return null;
  if (now - (prev.added ?? prev.at) < VERSION_AFTER_MS) return null;
  return { entryId: prev.id, savedAt: now, text: prev.text, kind: prev.kind, at: prev.at, ...(prev.by ? { by: prev.by } : {}) };
}

/** Pary z mapy → wersje według wpisu, od najnowszej. Uszkodzone pomijane. */
export function indexVersions(pairs: Iterable<[string, unknown]>): Map<string, EntryVersion[]> {
  const out = new Map<string, EntryVersion[]>();
  for (const [k, raw] of pairs) {
    const v = cleanVersion(k, raw);
    if (!v) continue;
    const list = out.get(v.entryId);
    if (list) list.push(v); else out.set(v.entryId, [v]);
  }
  for (const list of out.values()) list.sort((a, b) => b.savedAt - a.savedAt);
  return out;
}

/** Klucze wersji jednego wpisu ponad limit — najstarsze; na każdym urządzeniu ten sam wynik. */
export function versionKeysOverLimit(keys: readonly string[]): string[] {
  const savedAt = (k: string) => Number(k.split(SEP)[1]) || 0;
  return [...keys].sort((a, b) => savedAt(b) - savedAt(a) || (a < b ? -1 : a > b ? 1 : 0)).slice(ENTRY_VERSIONS_MAX);
}

export const isVersionOf = (key: string, entryId: string) => key.startsWith(`${entryId}${SEP}`);
