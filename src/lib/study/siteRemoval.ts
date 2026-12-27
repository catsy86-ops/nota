import { entrySiteId } from "./siteKey";
import type { StudySiteCut } from "./yStudy";

/**
 * Usunięcie całej budowy z dokumentu w jednej transakcji i „Cofnij” z dokładnym zrzutem (A1 planu 2026-12-02,
 * na razie dla przykładowej budowy). `yStudy` zdejmuje kartę, listy i wpisy; tu zdejmujemy resztę map, w których
 * klucz ma postać `rodzaj␁budowa␁…`: pomieszczenia i punkty, pomiary, rozliczenie, zlecenie z wyceną, rejestr wejść.
 * Wpisy tej budowy z kosza (`yJournalTrash.ts`) znikają razem z nią, bo po przywróceniu nie miałyby karty.
 * Faktury (`studyInvoices`) zostają — to dokumenty księgowe, nie dane budowy.
 */

const SEP = "\u0001";
const SITE_KEYED_MAPS = ["studyPoints", "studyMeasure", "studyBilling", "studyJobs", "studyEntryCheck"] as const;
const TRASH_MAP = "studyJournalTrash";
const ORIGIN = "site-remove";

export interface SiteCut {
  study: StudySiteCut;
  /** Nazwa mapy → usunięte pary klucz–wartość (wartości to zwykłe dane: te mapy nie mają zagnieżdżonych typów Yjs). */
  keyed: Record<string, [string, unknown][]>;
}

/** Tyle z `Y.Doc`, ile potrzeba — bez importu `yjs` (dostęp do Yjs tylko w warstwach `y*.ts`, reguła ESLint). */
interface DocLike {
  transact(fn: () => void, origin?: unknown): void;
  getMap<T>(name: string): { entries(): IterableIterator<[string, T]>; has(k: string): boolean; set(k: string, v: T): unknown; delete(k: string): void };
}

interface StudyApi {
  removeSite(siteId: string): StudySiteCut;
  restoreSite(cut: StudySiteCut): void;
}

/** Czy wartość z kosza wpisów (`{ at, entry }`) należy do budowy. */
function trashedAt(value: unknown, siteId: string): boolean {
  const e = (value as { entry?: { site?: unknown; siteId?: unknown } | null } | null)?.entry;
  if (!e || typeof e !== "object") return false;
  return entrySiteId({ site: typeof e.site === "string" ? e.site : "", ...(typeof e.siteId === "string" && e.siteId ? { siteId: e.siteId } : {}) }) === siteId;
}

const ownedBy = (key: string, siteId: string) => key.split(SEP)[1] === siteId;

export function cutSite(doc: DocLike, study: StudyApi, siteId: string): SiteCut {
  const keyed: SiteCut["keyed"] = {};
  let cut!: StudySiteCut;
  doc.transact(() => {
    cut = study.removeSite(siteId);
    for (const name of [...SITE_KEYED_MAPS, TRASH_MAP]) {
      const map = doc.getMap<unknown>(name);
      const gone: [string, unknown][] = [];
      for (const [k, v] of Array.from(map.entries())) if (name === TRASH_MAP ? trashedAt(v, siteId) : ownedBy(k, siteId)) { gone.push([k, v]); map.delete(k); }
      if (gone.length > 0) keyed[name] = gone;
    }
  }, ORIGIN);
  return { study: cut, keyed };
}

/** Odtwarza zrzut. Klucze, które powstały po usunięciu (np. nowy przykład), zostają — nie nadpisujemy nowszych danych. */
export function restoreCut(doc: DocLike, study: StudyApi, cut: SiteCut): void {
  doc.transact(() => {
    study.restoreSite(cut.study);
    for (const [name, pairs] of Object.entries(cut.keyed)) {
      const map = doc.getMap<unknown>(name);
      for (const [k, v] of pairs) if (!map.has(k)) map.set(k, v);
    }
  }, ORIGIN);
}
