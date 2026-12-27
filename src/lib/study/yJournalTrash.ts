import type * as Y from "yjs";
import { cleanEntry, timeInRange, type JournalEntry } from "./journalEntry";
import { journalFields } from "./journalFields";
import { isVersionOf } from "./entryVersions";

/**
 * Kosz wpisów z budowy (30 dni) w Y.Doc notatek. Mapa `studyJournalTrash`: id wpisu → `{ at, entry }`, gdzie `at` to
 * chwila usunięcia, a `entry` surowe pola wpisu (także z nowszej wersji aplikacji).
 *
 * Wpis przechodzi do osobnej mapy, zamiast dostać znacznik w `studyJournal`: godziny, materiał, protokoły, PDF,
 * powiadomienia, wyszukiwarka i paczka `.budowa` czytają tylko dziennik, więc nie muszą wiedzieć o koszu, a starsza
 * wersja aplikacji nie pokaże usuniętego wpisu jako żywego. O koszu pamiętają tylko pliki (`journalRefs.ts`).
 * Osobno od `yStudy.ts` (paczka startowa).
 */

const TRASH_ORIGIN = "study";
const DAY_MS = 24 * 60 * 60 * 1000;
const TRASH_DAYS = 30;

export interface TrashedEntry {
  entry: JournalEntry;
  deletedAt: number;
}

interface JournalApi {
  removeEntry(id: string): JournalEntry | null;
  restoreEntry(entry: JournalEntry): void;
}

const deletedAtOf = (raw: unknown): number | null => {
  const at = (raw as { at?: unknown } | null | undefined)?.at;
  return timeInRange(at) ? at : null;
};

/** Znacznik z przyszłości (przestawiony zegar) nie kwalifikuje do usunięcia — jak w koszu notatek. */
const isExpired = (deletedAt: number, now: number) => now - deletedAt > TRASH_DAYS * DAY_MS;

/** Wpisy, które jeszcze można przywrócić. Po 30 dniach znikają z listy od razu, także przed sprzątaniem. */
export const visibleTrash = (items: readonly TrashedEntry[], now: number): TrashedEntry[] => items.filter((t) => !isExpired(t.deletedAt, now));

/** Ile dni zostało do usunięcia na dobre (0–30). */
export const trashDaysLeft = (deletedAt: number, now: number): number =>
  Math.min(TRASH_DAYS, Math.max(0, Math.ceil((deletedAt - now) / DAY_MS) + TRASH_DAYS));

export function createYJournalTrash(doc: Y.Doc, study: JournalApi) {
  const trash = doc.getMap<unknown>("studyJournalTrash");
  const journal = doc.getMap<unknown>("studyJournal");
  const versions = doc.getMap<unknown>("studyEntryVersions");

  let snapshot: TrashedEntry[] | null = null;
  const listeners = new Set<() => void>();
  const onChange = () => { snapshot = null; listeners.forEach((l) => l()); };
  trash.observe(onChange);
  // Same klucze dziennika: wpis, który wrócił inną drogą (kopia, drugi telefon), znika z listy kosza.
  journal.observe(onChange);

  function read(id: string): TrashedEntry | null {
    const raw = trash.get(id);
    const deletedAt = deletedAtOf(raw);
    const entry = deletedAt === null ? null : cleanEntry((raw as { entry?: unknown }).entry);
    return entry && entry.id === id ? { entry, deletedAt: deletedAt! } : null;
  }

  /** Zawartość kosza, od ostatnio usuniętego. Wpis, który jest też w dzienniku, liczy się tylko tam. */
  function get(): TrashedEntry[] {
    if (snapshot) return snapshot;
    const out: TrashedEntry[] = [];
    for (const id of trash.keys()) {
      const item = journal.has(id) ? null : read(id);
      if (item) out.push(item);
    }
    snapshot = out.sort((a, b) => b.deletedAt - a.deletedAt || (a.entry.id < b.entry.id ? -1 : 1));
    return snapshot;
  }

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  /** Przenosi wpis z dziennika do kosza jedną transakcją: drugi telefon nie zobaczy stanu pośredniego. */
  function move(id: string, now: number): JournalEntry | null {
    let removed = null as JournalEntry | null;
    doc.transact(() => {
      // Kopia przez JSON: zagnieżdżone typy Yjs po usunięciu wpisu są puste i nie dadzą się wstawić drugi raz.
      const fields: unknown = JSON.parse(JSON.stringify(journalFields(journal.get(id)) ?? null));
      removed = study.removeEntry(id);
      if (removed) trash.set(id, { at: now, entry: fields });
    }, TRASH_ORIGIN);
    return removed;
  }

  /** Oddaje wpis do dziennika. Wpis, który już tam jest, zostaje bez zmian. `false` = nie ma go w koszu. */
  function restore(id: string): boolean {
    if (!read(id)) return false;
    const { entry } = trash.get(id) as { entry: JournalEntry };
    doc.transact(() => {
      trash.delete(id);
      study.restoreEntry(entry);
    }, TRASH_ORIGIN);
    return true;
  }

  /** Usuwa na dobre razem z historią zmian wpisu. Zwraca surowe pola usuniętych (do karencji ich plików). */
  function remove(ids: readonly string[]): object[] {
    const gone: object[] = [];
    doc.transact(() => {
      for (const id of ids) {
        if (!trash.has(id)) continue;
        const fields = (trash.get(id) as { entry?: unknown } | null)?.entry;
        if (fields && typeof fields === "object") gone.push(fields);
        trash.delete(id);
        if (journal.has(id)) continue;
        for (const k of Array.from(versions.keys())) if (isVersionOf(k, id)) versions.delete(k);
      }
    }, TRASH_ORIGIN);
    return gone;
  }

  /** Klucze po terminie, także wpisów, których ta wersja nie umie przeczytać. */
  const expiredIds = (now: number): string[] =>
    Array.from(trash.entries()).filter(([, raw]) => { const at = deletedAtOf(raw); return at !== null && isExpired(at, now); }).map(([id]) => id);

  return { get, subscribe, move, restore, remove, expiredIds };
}
