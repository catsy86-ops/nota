import * as Y from "yjs";
import { indexVersions, isVersionOf, storedVersion, versionKey, versionKeysOverLimit, type EntryVersion } from "./entryVersions";
import { journalFields } from "./journalFields";
import { entrySiteId, siteKey } from "./siteKey";
import type { FaultPatch } from "./faults";
import { cleanSite, foldName, SITE_CARD_KEYS, type SiteCard } from "./sites";
import { cleanDump, stateFromDump, type Column, type DeviceRounds, type StudyDump, type StudyState } from "./studyDump";
import {
  cleanEntry, DAY_RE, FAULT_AFTER_KEEP, FAULT_OWNER_MAX, JOURNAL_ENTRY_KEYS, JOURNAL_MAX_TEXT, JOURNAL_SOLUTION_MAX, KEYED_ENTRY_MAPS, ORDERED_ENTRY_LISTS,
  type JournalEntry, type OrderMark,
} from "./journalEntry";
import { cleanCard, reviewCard, type ReviewCard } from "./srs";
import type { Boss, WaGroup } from "./boss";
import { keepLatestExams, type ExamResult } from "./exam";
import type { CustomEntry } from "./custom";
import {
  composeSiteLists, itemKey, itemSiteId, LIST_FIELD, listItemId, listItemValue, metaKey, sameItem, SITE_LIST_KINDS, stripLists,
  type SiteListKind, type StageItem,
} from "./siteItems";
import type { SiteStage } from "./stages";
import { mergeStored } from "@/lib/extraFields";
import { fnv1a } from "@/lib/fnv1a";

/** Pola znane tej wersji (D1.1): reszta wpisu z dokumentu przechodzi przy nadpisaniu (`mergeStored`). */
const ROUNDS_KNOWN = ["rounds", "best"] as const;
const REVIEW_KNOWN = ["reps", "interval", "ease", "due", "last", "lapses", "seen", "right", "first", "stability", "difficulty", "state"] as const;
const BOSS_KNOWN = ["name", "phone"] as const;
const GROUP_KNOWN = ["name", "link"] as const;
const CUSTOM_KNOWN = ["kind", "id", "topic", "question", "correct", "wrong", "explanation", "text", "title"] as const;

/**
 * Dane Nauki w Y.Doc notatek — synchronizują się i trafiają do pliku sync razem
 * z nimi. Moduł nie importuje materiału (`content.ts`): jest w głównej paczce
 * (odśmiecanie zdjęć, kopia zapasowa), a materiał ładuje się dopiero na /nauka.
 * Przynależność do materiału (znane tematy, pytania, punkty) sprawdza `store.ts`.
 *
 * Każdy wpis, temat, punkt i dzień to osobny klucz mapy: dwa telefony
 * dopisujące wpisy albo przesuwające różne tematy scalają się bez strat.
 * Licznik rund jest per urządzenie (suma), bo `rounds + 1` z dwóch telefonów
 * dałby po scaleniu jedną rundę zamiast dwóch. Seria liczy się z dni z rundą.
 */

/** Origin transakcji Nauki — odróżnia lokalne zmiany od tych z sieci i z migracji. */
const STUDY_ORIGIN = "study";

/** Zrzut budowy z `removeSite`: karta, wpisy i listy karty jako zwykłe dane (bez typów Yjs), bieżąca budowa, jeśli to ta. */
export interface StudySiteCut {
  siteId: string;
  card?: Record<string, unknown>;
  entries: Record<string, unknown>[];
  items: [string, unknown][];
  /** Wersje wpisów tej budowy (P2.3, `studyEntryVersions`). */
  versions?: [string, unknown][];
  current?: string;
}
const MIGRATION_ORIGIN = "study-migration";

/** Klucze zdjęć dziennika w dokumencie — dla odśmiecania i synchronizacji obrazów. */
// Klucze zdjęć dziennika w dokumencie — w osobnym, małym module (rdzeń synchronizacji go używa).
export { journalRefsIn } from "./journalRefs";
// Wpis dziennika (typ, limity, czyszczenie) mieszka w `journalEntry.ts`; tu fasada dla dotychczasowych importów.
export * from "./journalEntry";
export * from "./studyDump";

/** D1.1: znane pola pozycji list budowy (`studySiteItems`) — nieznane, z nowszej wersji, przechodzą przez zapis. */
const SITE_ITEM_KEYS: Record<SiteListKind, readonly string[]> = {
  stage: ["name", "done", "order"],
  short: ["id", "text", "qty", "status", "at", "changed", "due", "by", "place"],
  order: ["at", "items"],
  hours: ["minutes", "by"],
  docs: ["name", "size", "type", "at"],
  service: ["id", "text", "at", "due", "done", "solution"],
  todo: ["text", "at", "doneAt"],
};

export function createYStudy(doc: Y.Doc) {
  /** Wpisy dziennika: id → mapa pól (D5), starsze zapisy to zwykłe obiekty (`journalFields`). */
  const journal = doc.getMap<unknown>("studyJournal");
  const board = doc.getMap<Column>("studyBoard");
  const checked = doc.getMap<true>("studyChecked");
  const missed = doc.getMap<true>("studyMissed");
  const days = doc.getMap<true>("studyDays");
  /** Id urządzenia → jego rundy i najlepszy wynik. */
  const rounds = doc.getMap<DeviceRounds>("studyRounds");
  /** Wyniki egzaminów próbnych (P-3): id → wynik. */
  const exams = doc.getMap<ExamResult>("studyExams");
  const meta = doc.getMap<unknown>("studyMeta");
  /** Karty budów (id → karta). */
  // Karta jako mapa pól (krok 2 planu Etap 6): zapis zmienia tylko pola, które się różnią. Stare zapisy (zwykły obiekt) nadal się czytają.
  const sites = doc.getMap<unknown>("studySites");
  /** Urządzenia, których stary zapis jest już w dokumencie (id urządzenia → czas). */
  const migrations = doc.getMap<number>("studyMigrations");
  /** Powtórki: id pytania → karta SM-2. Klucz per pytanie — dwa telefony scalają różne pytania. */
  const review = doc.getMap<ReviewCard>("studyReview");
  /** Własne pytania i punkty listy (`custom.ts`): id → wpis. */
  const custom = doc.getMap<CustomEntry>("studyCustom");
  /** Etapy, braki i historia zamówień budów — pozycja na klucz (`siteItems.ts`). */
  const siteItems = doc.getMap<unknown>("studySiteItems");
  /** P2.3 Poprzednie wersje wpisów: `wpis␁czas zapisu` → treść, rodzaj, data, autor (`entryVersions.ts`). */
  const versions = doc.getMap<unknown>("studyEntryVersions");

  let snapshot: StudyState | null = null;
  const listeners = new Set<() => void>();
  const onChange = () => {
    snapshot = null;
    listeners.forEach((l) => l());
  };
  for (const m of [board, checked, missed, days, rounds, exams, meta, review, custom] as Y.Map<unknown>[]) m.observe(onChange);
  // Pola wpisu i karty są w mapach zagnieżdżonych — zmiana pola to zdarzenie głębokie.
  // D10: oczyszczony wpis czeka na zmianę **tego** wpisu. Wcześniej każda zmiana w Pracy czyściła cały Dziennik od nowa.
  const cleaned = new Map<string, JournalEntry | null>();
  journal.observeDeep((events) => {
    for (const ev of events) {
      if (ev.path.length > 0) cleaned.delete(String(ev.path[0]));
      else for (const id of ev.changes.keys.keys()) cleaned.delete(id);
    }
    onChange();
  });
  const cleanJournal = (): JournalEntry[] => {
    const out: JournalEntry[] = [];
    for (const [id, raw] of journal.entries()) {
      let entry = cleaned.get(id);
      if (entry === undefined) cleaned.set(id, entry = cleanEntry(journalFields(raw)));
      if (entry) out.push(entry);
    }
    return out;
  };
  // Wersje mają osobny indeks i słuchaczy — zmiana historii nie przelicza całego stanu Pracy.
  let versionIndex: Map<string, EntryVersion[]> | null = null;
  const versionListeners = new Set<() => void>();
  versions.observe(() => { versionIndex = null; versionListeners.forEach((l) => l()); });
  const entryVersions = (): Map<string, EntryVersion[]> => (versionIndex ??= indexVersions(versions.entries()));
  function subscribeVersions(cb: () => void): () => void {
    versionListeners.add(cb);
    return () => versionListeners.delete(cb);
  }
  // 2.8: karta z listami, oczyszczona, czeka na zmianę **tej** budowy (karty albo pozycji jej list).
  // `null` = zapis, z którego nie da się złożyć karty.
  const cards = new Map<string, SiteCard | null>();
  sites.observeDeep((events) => {
    for (const ev of events) {
      if (ev.path.length > 0) cards.delete(String(ev.path[0]));
      else for (const id of (ev as Y.YMapEvent<unknown>).keysChanged) cards.delete(id);
    }
    onChange();
  });
  siteItems.observe((ev) => {
    for (const k of ev.keysChanged) cards.delete(itemSiteId(k));
    onChange();
  });

  /** Karta budowy z mapy; starszy zapis (zwykły obiekt) zwracany jak jest. */
  function readCard(id: string): SiteCard | undefined {
    const v = sites.get(id);
    if (v === undefined) return undefined;
    return v instanceof Y.Map ? (v.toJSON() as SiteCard) : (v as SiteCard);
  }

  /** Karta jako mapa pól: zapisuje tylko pola, które się zmieniły, i kasuje te, których już nie ma. */
  function writeCard(id: string, card: SiteCard): void {
    const cur = sites.get(id);
    const fields = Object.entries(card).filter(([, v]) => v !== undefined) as [string, unknown][];
    if (!(cur instanceof Y.Map)) {
      sites.set(id, new Y.Map<unknown>(fields));
      return;
    }
    for (const [k, v] of fields) if (JSON.stringify(cur.get(k)) !== JSON.stringify(v)) cur.set(k, v);
    // Kasujemy tylko pola znane tej wersji — pola z nowszej zostają (Plan-nowy 1.4).
    for (const k of Array.from(cur.keys())) if (SITE_CARD_KEYS.has(k) && !fields.some(([f]) => f === k)) cur.delete(k);
  }

  /** Wpis jako mapa pól: zmiana jednego pola nie kasuje zmian innych pól z drugiego telefonu (D5). */
  function writeEntry(id: string, entry: JournalEntry): void {
    const cur = journal.get(id);
    const next = entry as unknown as Record<string, unknown>;
    if (!(cur instanceof Y.Map)) {
      const m = new Y.Map<unknown>();
      journal.set(id, m);
      for (const [k, v] of Object.entries(next)) if (v !== undefined) setEntryField(m, k, v);
      ensureContainers(m, next);
      return;
    }
    // Listy i słowniki zostają jako puste kontenery zamiast znikać: dwa telefony, które dopiero zaczynają dodawać
    // elementy, muszą pisać do tego samego `Y.Array`/`Y.Map`, inaczej jeden z nich tworzy własny i przegrywa (W11).
    for (const k of Array.from(cur.keys())) {
      if (next[k] === undefined && JOURNAL_ENTRY_KEYS.has(k) && !ORDERED_ENTRY_LISTS.has(k) && !KEYED_ENTRY_MAPS.has(k)) cur.delete(k);
    }
    ensureContainers(cur, next);
    // Pole zapisujemy tylko, gdy się zmieniło — brak zbędnych zapisów, które nadpisywałyby cudze zmiany.
    for (const [k, v] of Object.entries(next)) {
      if (v !== undefined) setEntryField(cur, k, v);
    }
  }

  /** Tworzy brakujące puste listy/słowniki wpisu (albo opróżnia te, których nowa wartość nie ma). */
  function ensureContainers(m: Y.Map<unknown>, next: Record<string, unknown>): void {
    for (const k of ORDERED_ENTRY_LISTS) if (next[k] === undefined) setOrderedList(m, k, []);
    for (const k of KEYED_ENTRY_MAPS) if (next[k] === undefined) setKeyedMap(m, k, {});
  }

  /**
   * Pole wpisu. `checked` (odhaczone punkty listy) jest zbiorem, więc to mapa `id → true`: dwa telefony
   * odhaczające różne punkty nie nadpisują się (krok 3 planu Etap 6). Kolejność nie ma znaczenia.
   * `images` i `fittings` to uporządkowane listy `Y.Array` (wersja 2): dodane na dwóch telefonach
   * zostają obie, a kolejność jest zachowana. Pozostałe pola zapisujemy jako wartość.
   */
  function setEntryField(m: Y.Map<unknown>, k: string, v: unknown): void {
    if (k === "checked" && Array.isArray(v)) {
      const cur = m.get(k);
      if (cur instanceof Y.Map) {
        const want = new Set(v as string[]);
        for (const id of Array.from(cur.keys())) if (!want.has(id)) cur.delete(id);
        for (const id of want) if (cur.get(id) !== true) cur.set(id, true);
      } else {
        m.set(k, new Y.Map<unknown>());
        const fresh = m.get(k) as Y.Map<unknown>;
        for (const id of new Set(v as string[])) fresh.set(id, true);
      }
      return;
    }
    if (ORDERED_ENTRY_LISTS.has(k) && Array.isArray(v)) {
      setOrderedList(m, k, v);
      return;
    }
    if (KEYED_ENTRY_MAPS.has(k) && v && typeof v === "object" && !Array.isArray(v)) {
      setKeyedMap(m, k, v as Record<string, unknown>);
      return;
    }
    if (JSON.stringify(m.get(k)) !== JSON.stringify(v)) m.set(k, v);
  }

  /**
   * Słownik per zdjęcie jako `Y.Map`: zapisuje tylko klucze, które się zmieniły, i kasuje te, których już nie ma.
   * Starszy zapis (zwykły obiekt) zamienia się na `Y.Map` przy pierwszym zapisie; odczyt działa dla obu postaci.
   */
  function setKeyedMap(m: Y.Map<unknown>, k: string, next: Record<string, unknown>): void {
    let cur = m.get(k);
    if (!(cur instanceof Y.Map)) {
      m.set(k, new Y.Map<unknown>());
      cur = m.get(k) as Y.Map<unknown>;
    }
    const map = cur as Y.Map<unknown>;
    for (const key of Array.from(map.keys())) if (next[key] === undefined) map.delete(key);
    for (const [key, val] of Object.entries(next)) {
      if (val !== undefined && JSON.stringify(map.get(key)) !== JSON.stringify(val)) map.set(key, val);
    }
  }

  /**
   * Zmienia uporządkowaną listę tak, żeby zapisać tylko różnicę: usuwa pozycje, których nie ma już
   * w `next`, i wstawia brakujące na właściwe miejsca. Starszy zapis (zwykła tablica) zamienia się
   * na `Y.Array` przy pierwszym zapisie (migracja leniwa — przy odczycie działa obie postaci).
   */
  function setOrderedList(m: Y.Map<unknown>, k: string, next: unknown[]): void {
    const cur = m.get(k);
    if (!(cur instanceof Y.Array)) {
      const arr = new Y.Array<unknown>();
      m.set(k, arr);
      if (next.length) arr.push(next);
      return;
    }
    const key = (x: unknown) => JSON.stringify(x);
    const want = next.map(key);
    // Zostają pozycje, które da się dopasować w tej samej kolejności do `want`; reszta znika.
    const have = cur.toArray().map(key);
    const matched = new Set<number>();
    let w = 0;
    have.forEach((h, i) => {
      const at = want.indexOf(h, w);
      if (at >= 0) { matched.add(i); w = at + 1; }
    });
    for (let i = have.length - 1; i >= 0; i--) if (!matched.has(i)) cur.delete(i, 1);
    // Teraz to podciąg `want`; brakujące wstawiamy po kolei.
    let pos = 0;
    for (let j = 0; j < next.length; j++) {
      const at = cur.length > pos ? cur.get(pos) : undefined;
      if (cur.length > pos && key(at) === want[j]) { pos++; continue; }
      cur.insert(pos, [next[j]]);
      pos++;
    }
  }

  /** Wpis dziennika jako obiekt (po oczyszczeniu); `null` gdy brak lub uszkodzony. */
  function readEntry(id: string): JournalEntry | null {
    return cleanEntry(journalFields(journal.get(id)));
  }

  /** Dokument jako zwykły obiekt, przez `cleanDump` — śmieci od peera nie wywrócą widoku. */
  function dump(): StudyDump {
    const rest = cleanDump({
      board: Object.fromEntries(board.entries()),
      checked: Object.fromEntries(checked.entries()),
      missed: Object.fromEntries(missed.entries()),
      journal: [],
      days: Array.from(days.keys()),
      rounds: Object.fromEntries(rounds.entries()),
      exams: Object.fromEntries(exams.entries()),
      site: meta.get("site"),
      sites: {},
      review: Object.fromEntries(review.entries()),
      boss: meta.get("boss"),
      group: meta.get("waGroup"),
      custom: Object.fromEntries(custom.entries()),
      versions: Object.fromEntries(versions.entries()),
    });
    return { ...rest, journal: cleanJournal(), sites: cleanCards() };
  }

  /** Karty z listami, oczyszczone. Listy z osobnej mapy nadpisują dawne pola karty (zostają tylko w kartach sprzed migracji). */
  function cleanCards(): Record<string, SiteCard> {
    const ids = Array.from(sites.keys()).filter((id) => id !== "__proto__"); // ustawiłby prototyp zamiast pola (D7)
    const stale = new Set(ids.filter((id) => !cards.has(id)));
    if (stale.size > 0) {
      const lists = composeSiteLists(Array.from(siteItems.entries()).filter(([k]) => stale.has(itemSiteId(k))));
      for (const id of stale) {
        const card = cleanSite({ ...readCard(id), ...lists.get(id) });
        cards.set(id, card?.id === id ? card : null);
      }
    }
    const out: Record<string, SiteCard> = {};
    for (const id of ids) { const card = cards.get(id); if (card) out[id] = card; }
    return out;
  }

  /**
   * Zapisuje pozycje listy jako osobne klucze — bez transakcji (woła ją zapis). Dawne pole karty
   * przechodzi do mapy przy pierwszym zapisie tej listy; potem ze znacznikiem lista jest w mapie.
   */
  function writeListItems(siteId: string, kind: SiteListKind, next: readonly unknown[], base: readonly unknown[]): void {
    const want = new Map(next.map((x) => [listItemId(kind, x), listItemValue(kind, x)] as const));
    const had = new Map(base.map((x) => [listItemId(kind, x), listItemValue(kind, x)] as const));
    for (const id of had.keys()) {
      const k = itemKey(siteId, kind, id);
      if (!want.has(id) && siteItems.has(k)) siteItems.delete(k);
    }
    // Kolejność etapu: zachowana z mapy; nowy etap — na koniec (największa + 1).
    let maxOrder = -1;
    if (kind === "stage") {
      for (const [k, v] of siteItems.entries()) {
        if (k.startsWith(itemKey(siteId, "stage", "")) && typeof (v as StageItem)?.order === "number") maxOrder = Math.max(maxOrder, (v as StageItem).order);
      }
    }
    for (const [id, value] of want) {
      if (had.has(id) && sameItem(kind, had.get(id), value)) continue;
      const k = itemKey(siteId, kind, id);
      if (kind === "stage") {
        const prev = siteItems.get(k) as StageItem | undefined;
        const order = typeof prev?.order === "number" ? prev.order : (maxOrder += 1);
        siteItems.set(k, mergeStored({ ...(value as object), order }, prev, SITE_ITEM_KEYS.stage));
      } else siteItems.set(k, mergeStored(value as object, siteItems.get(k), SITE_ITEM_KEYS[kind]));
    }
    if (!siteItems.has(metaKey(siteId, kind))) siteItems.set(metaKey(siteId, kind), true);
  }

  /** Dawne listy w polach karty (sprzed `studySiteItems`) → mapa; pola znikają z karty. Bez transakcji. */
  function migrateCardLists(siteId: string, source?: SiteCard): void {
    const stored = readCard(siteId);
    for (const kind of SITE_LIST_KINDS) {
      if (siteItems.has(metaKey(siteId, kind))) continue;
      const legacy = (stored?.[LIST_FIELD[kind]] ?? source?.[LIST_FIELD[kind]]) as unknown[] | undefined;
      if (legacy && legacy.length > 0) writeListItems(siteId, kind, legacy, []);
      else if (legacy) siteItems.set(metaKey(siteId, kind), true);
    }
    if (stored && SITE_LIST_KINDS.some((k) => stored[LIST_FIELD[k]] !== undefined)) writeCard(siteId, stripLists(stored));
  }

  function get(): StudyState {
    if (!snapshot) snapshot = stateFromDump(dump());
    return snapshot;
  }

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  const transact = (fn: () => void, origin: string = STUDY_ORIGIN) => doc.transact(fn, origin);
  const toggleIn = (m: Y.Map<true>, key: string, on: boolean) => { if (on) { if (!m.has(key)) m.set(key, true); } else if (m.has(key)) m.delete(key); };

  function setColumn(topicId: string, column: Column): void {
    transact(() => {
      if (column === "todo") { if (board.has(topicId)) board.delete(topicId); } else if (board.get(topicId) !== column) board.set(topicId, column);
    });
  }

  function setChecked(itemId: string, on: boolean): void {
    transact(() => toggleIn(checked, itemId, on));
  }

  function clearChecked(): void {
    transact(() => { for (const k of Array.from(checked.keys())) checked.delete(k); });
  }

  /** Odhacza punkty z powrotem jedną transakcją („Cofnij” po wyczyszczeniu). */
  function restoreChecked(ids: string[]): void {
    transact(() => { for (const id of ids) toggleIn(checked, id, true); });
  }

  /**
   * Runda quizu na urządzeniu `device`: licznik i najlepszy wynik tego urządzenia,
   * dzień do serii, zdegradowane tematy, zmiany listy błędów i terminy powtórek —
   * jedną transakcją.
   */
  function recordRound(device: string, percent: number, day: string, demote: string[], results: { id: string; ok: boolean }[]): void {
    transact(() => {
      const prev = rounds.get(device);
      const best = prev?.best ?? null;
      rounds.set(device, mergeStored({ rounds: (prev?.rounds ?? 0) + 1, best: best === null ? percent : Math.max(best, percent) }, prev, ROUNDS_KNOWN) as DeviceRounds);
      if (DAY_RE.test(day) && !days.has(day)) days.set(day, true);
      for (const id of demote) if (board.get(id) === "done") board.set(id, "doing");
      applyAnswers(day, results);
    });
  }

  /** Lista „do powtórki błędów” i karty powtórek po odpowiedziach (w transakcji wołającego). */
  function applyAnswers(day: string, results: { id: string; ok: boolean }[]): void {
    for (const r of results) toggleIn(missed, r.id, !r.ok);
    if (!DAY_RE.test(day)) return;
    for (const r of results) {
      const prevCard = cleanCard(review.get(r.id)) ?? undefined;
      const nextCard = reviewCard(prevCard, r.ok, day);
      // Pola nowszej wersji karty (np. inny algorytm powtórek) zostają przy odpowiedzi na tej wersji (D1.1).
      if (nextCard !== prevCard) review.set(r.id, mergeStored(nextCard, review.get(r.id), REVIEW_KNOWN) as ReviewCard);
    }
  }

  /**
   * Odpowiedzi z trwającej rundy zapisane od razu (przerwana runda nie gubi ich): tylko „do powtórki błędów” i karty
   * powtórek. Rekord, licznik rund i seria zostają przy zakończeniu rundy (`recordRound`).
   */
  function recordAnswers(day: string, results: { id: string; ok: boolean }[]): void {
    if (results.length) transact(() => applyAnswers(day, results));
  }

  /**
   * Wynik egzaminu próbnego: osobny wpis. Nie rusza tablicy, powtórek (SRS) ani serii;
   * trzyma ostatnie `EXAM_KEEP` wyników.
   */
  function recordExam(exam: ExamResult): void {
    transact(() => {
      exams.set(exam.id, exam);
      const kept = new Set(keepLatestExams(Array.from(exams.values())).map((e) => e.id));
      for (const k of Array.from(exams.keys())) if (!kept.has(k)) exams.delete(k);
    });
  }

  /** Dopisuje wpis (z kartą nowej budowy); problem przy temacie z „Umiem” cofa go do „W trakcie”. */
  function addEntry(entry: JournalEntry, newSite?: SiteCard): void {
    transact(() => {
      if (newSite && !sites.has(newSite.id)) writeCard(newSite.id, newSite);
      writeEntry(entry.id, entry);
      if (entry.kind === "problem" && entry.topic && board.get(entry.topic) === "done") board.set(entry.topic, "doing");
    });
  }

  /**
   * Zmienia wpis w całości (edycja w arkuszu). Wpis, który stał się problemem albo
   * problem przeniesiony na inny temat, cofa temat z „Umiem” — jak nowy problem.
   */
  function updateEntry(entry: JournalEntry, newSite?: SiteCard, version?: EntryVersion | null): void {
    transact(() => {
      if (newSite && !sites.has(newSite.id)) writeCard(newSite.id, newSite);
      const prev = readEntry(entry.id);
      writeEntry(entry.id, entry);
      if (version) {
        versions.set(versionKey(entry.id, version.savedAt), storedVersion(version));
        const own = Array.from(versions.keys()).filter((k) => isVersionOf(k, entry.id));
        for (const k of versionKeysOverLimit(own)) versions.delete(k);
      }
      const newProblem = entry.kind === "problem" && entry.topic && (prev?.kind !== "problem" || prev.topic !== entry.topic);
      if (newProblem && board.get(entry.topic!) === "done") board.set(entry.topic!, "doing");
    });
  }

  /** Zapisuje, które zamówienie objęło wpisy i ile z nich; z `was` („Cofnij”) tylko tam, gdzie nadal jest oznaczenie z tej chwili. */
  function setOrderMarks(marks: readonly OrderMark[], was?: number): void {
    transact(() => {
      for (const { id, ordered, orderedMat } of marks) {
        const e = readEntry(id);
        if (e && (was === undefined || e.ordered === was)) writeEntry(id, { ...e, ordered, orderedMat });
      }
    });
  }

  /** Problem rozwiązany (`at`) albo z powrotem otwarty (`null`). */
  function setResolved(id: string, at: number | null): void {
    const e = readEntry(id);
    if (!e || e.kind !== "problem") return;
    const { resolved: _, ...rest } = e;
    transact(() => writeEntry(id, at === null ? rest : { ...rest, resolved: at }));
  }

  /** Usterka (P2.3): odpowiedzialny, termin i zdjęcia po naprawie. Pusta wartość kasuje pole; inny rodzaj wpisu — nic. */
  function setFault(id: string, patch: FaultPatch): void {
    const e = readEntry(id);
    if (!e || e.kind !== "problem") return;
    const next: JournalEntry = { ...e };
    if (patch.owner !== undefined) { const t = patch.owner.trim().slice(0, FAULT_OWNER_MAX); if (t) next.owner = t; else delete next.owner; }
    if (patch.due !== undefined) { if (patch.due && DAY_RE.test(patch.due)) next.due = patch.due; else delete next.due; }
    if (patch.after !== undefined) { if (patch.after.length) next.after = patch.after.slice(0, FAULT_AFTER_KEEP); else delete next.after; }
    if (patch.text !== undefined) next.text = patch.text.trim().slice(0, JOURNAL_MAX_TEXT);
    if (patch.stage !== undefined && patch.stage !== (e.faultStage ?? null)) {
      delete next.faultStage; delete next.faultStageAt;
      if (patch.stage) { next.faultStage = patch.stage; next.faultStageAt = Date.now(); }
    }
    transact(() => writeEntry(id, next));
  }

  /** Opis rozwiązania problemu; pusty tekst usuwa opis. Inny rodzaj wpisu — nic. */
  function setSolution(id: string, text: string): void {
    const e = readEntry(id);
    if (!e || e.kind !== "problem") return;
    const { solution: _, ...rest } = e;
    const t = text.trim().slice(0, JOURNAL_SOLUTION_MAX);
    transact(() => writeEntry(id, t ? { ...rest, solution: t } : rest));
  }

  /** Przywraca usunięty wpis (Cofnij); wpis, który w międzyczasie wrócił, zostaje. */
  function restoreEntry(entry: JournalEntry): void {
    transact(() => { if (!journal.has(entry.id)) writeEntry(entry.id, entry); });
  }

  function removeEntry(id: string): JournalEntry | null {
    const found = get().journal.find((e) => e.id === id) ?? null;
    if (found) transact(() => journal.delete(id));
    return found;
  }

  /**
   * Usuwa budowę razem z kartą, listami karty (`studySiteItems`) i wpisami dziennika tej budowy (P0.1: przykładowa budowa).
   * Inne mapy budowy (punkty, rozliczenie, zlecenie, rejestr wejść) usuwa `siteRemoval.ts` w tej samej transakcji.
   * Zwraca zrzut jako zwykłe dane — `restoreSite` odtwarza z niego dokładnie to, co było (także zmiany użytkownika).
   */
  function removeSite(siteId: string): StudySiteCut {
    const cut: StudySiteCut = { siteId, entries: [], items: [] };
    if (!siteId) return cut;
    // Klucze list karty: `budowa␁rodzaj␁id` i `budowa␁meta␁rodzaj` (`siteItems.ts`) — z separatorem, żeby budowa „a” nie łapała „ab”.
    const prefix = `${siteId}`;
    // Z mapy, nie z projekcji: projekcja pomija wpisy, których ta wersja nie umie przeczytać, i zostawały jako sieroty.
    const ids = Array.from(journal.entries()).filter(([, v]) => {
      const f = journalFields(v) as { site?: unknown; siteId?: unknown } | null | undefined;
      if (!f || typeof f !== "object") return false;
      return entrySiteId({ site: typeof f.site === "string" ? f.site : "", ...(typeof f.siteId === "string" && f.siteId ? { siteId: f.siteId } : {}) }) === siteId;
    }).map(([id]) => id);
    transact(() => {
      for (const id of ids) {
        // Najstarsze wpisy to zwykłe obiekty, nie `Y.Map`: kasowały się bez śladu w zrzucie i „Cofnij” ich nie oddawało (D15).
        cut.entries.push(journalFields(journal.get(id)) as Record<string, unknown>);
        journal.delete(id);
      }
      for (const k of Array.from(siteItems.keys())) if (k.startsWith(prefix)) { cut.items.push([k, siteItems.get(k)]); siteItems.delete(k); }
      const gone = new Set(ids);
      for (const k of Array.from(versions.keys())) if (gone.has(k.split("")[0])) { (cut.versions ??= []).push([k, versions.get(k)]); versions.delete(k); }
      const card = sites.get(siteId);
      if (card !== undefined) { cut.card = card instanceof Y.Map ? card.toJSON() as Record<string, unknown> : card as Record<string, unknown>; sites.delete(siteId); }
      const cur = meta.get("site");
      if (typeof cur === "string" && cur.trim() && siteKey(cur) === siteId) { cut.current = cur; meta.set("site", ""); }
    });
    return cut;
  }

  /** Odtwarza budowę z `removeSite` („Cofnij”). Klucze, które w międzyczasie powstały na nowo, zostają nietknięte. */
  function restoreSite(cut: StudySiteCut): void {
    transact(() => {
      if (cut.card && !sites.has(cut.siteId)) sites.set(cut.siteId, new Y.Map<unknown>(Object.entries(cut.card)));
      for (const [k, v] of cut.items) if (!siteItems.has(k)) siteItems.set(k, v);
      for (const e of cut.entries) if (typeof e.id === "string" && !journal.has(e.id)) writeEntry(e.id, e as unknown as JournalEntry);
      for (const [k, v] of cut.versions ?? []) if (!versions.has(k)) versions.set(k, v);
      if (cut.current && meta.get("site") === "") meta.set("site", cut.current);
    });
  }

  /** Szef do raportów; `null` usuwa kontakt. */
  function setBoss(boss: Boss | null): void {
    transact(() => { if (boss) meta.set("boss", mergeStored(boss, meta.get("boss"), BOSS_KNOWN)); else if (meta.has("boss")) meta.delete("boss"); });
  }

  /** Grupa WhatsApp na raporty; `null` ją usuwa. */
  function setGroup(group: WaGroup | null): void {
    transact(() => { if (group) meta.set("waGroup", mergeStored(group, meta.get("waGroup"), GROUP_KNOWN)); else if (meta.has("waGroup")) meta.delete("waGroup"); });
  }

  function setSite(site: string): void {
    transact(() => { if (meta.get("site") !== site) meta.set("site", site); });
  }

  /**
   * Zapisuje kartę budowy. Zmiana nazwy przenosi też bieżącą budowę arkusza,
   * jeśli to była ta (`prevName`) — inaczej następny wpis założyłby starą od nowa.
   */
  function saveSite(card: SiteCard, prevName?: string): void {
    transact(() => {
      // Listy karty są w osobnej mapie: tu tylko przeniesienie dawnych pól (stara karta albo kopia), potem sama karta.
      migrateCardLists(card.id, card);
      writeCard(card.id, stripLists(card));
      const cur = meta.get("site");
      if (prevName && typeof cur === "string" && foldName(cur) === foldName(prevName) && cur !== card.name) meta.set("site", card.name);
    });
  }

  /**
   * Zmienia listę karty budowy (etapy, braki, historia zamówień): zapisuje tylko różnicę między
   * `base` (lista, od której zaczął użytkownik) a `next`. Pozycje dopisane w tym czasie na drugim
   * telefonie zostają — usuwamy tylko to, co było w `base`.
   */
  function setSiteList(siteId: string, kind: SiteListKind, next: readonly unknown[], base: readonly unknown[]): void {
    transact(() => {
      migrateCardLists(siteId);
      writeListItems(siteId, kind, next, base);
    });
  }

  /**
   * Domyślne etapy budowy zapisane pierwszy raz (B2 przeglądu 2026-12-29). Dwa telefony bez zasięgu zapisywały każdy
   * swoją całą listę i po scaleniu ginęło jedno odhaczenie. Tu lista powstaje jako aktualizacja Yjs o identyfikatorze
   * klienta wyliczonym z jej treści: na obu telefonach identyczna, więc scala się w jedną, a zmiany idą po niej osobno.
   * `false` — listy nie ma w dokumencie w tej postaci (np. zapisano ją i usunięto wcześniej) i trzeba zapisać całą.
   */
  function seedStages(siteId: string, list: readonly SiteStage[]): boolean {
    const items = list.map((s, order) => [itemKey(siteId, "stage", s.id), { ...(listItemValue("stage", s) as object), order }] as const);
    const seed = new Y.Doc();
    seed.clientID = parseInt(fnv1a(JSON.stringify([siteId, items])), 16);
    const map = seed.getMap<unknown>("studySiteItems");
    seed.transact(() => {
      for (const [k, v] of items) map.set(k, v);
      map.set(metaKey(siteId, "stage"), true);
    });
    const update = Y.encodeStateAsUpdate(seed);
    seed.destroy();
    transact(() => {
      migrateCardLists(siteId);
      if (!siteItems.has(metaKey(siteId, "stage"))) Y.applyUpdate(doc, update, STUDY_ORIGIN);
    });
    return items.every(([k, v]) => JSON.stringify(siteItems.get(k)) === JSON.stringify(v));
  }

  /**
   * Dodaje własne pytanie albo punkt. Id nadaje wywołujący (`c-…`), a nowy wpis
   * nie nadpisuje istniejącego o tym samym id.
   */
  function addCustom(entry: CustomEntry): void {
    if (!custom.has(entry.id)) custom.set(entry.id, entry);
  }

  /** Usuwa własny wpis razem z jego powtórkami, błędami i odhaczeniem — nie zostaje po nim śmieć. */
  function removeCustom(id: string): CustomEntry | null {
    const prev = custom.get(id) ?? null;
    if (!prev) return null;
    transact(() => {
      custom.delete(id);
      review.delete(id);
      missed.delete(id);
      checked.delete(id);
    });
    return prev;
  }

  /** Edycja własnego wpisu: nowa treść pod tym samym id — powtórki i błędy zostają (§4 P6). */
  function updateCustom(entry: CustomEntry): void {
    if (custom.has(entry.id)) custom.set(entry.id, mergeStored(entry, custom.get(entry.id), CUSTOM_KNOWN) as CustomEntry);
  }

  /** Cofnięcie usunięcia: wpis wraca z tym samym id, a z `marks` także jego powtórka, błąd i odhaczenie. */
  function restoreCustom(entry: CustomEntry, marks: { review?: ReviewCard; missed?: boolean; checked?: boolean } = {}): void {
    transact(() => {
      custom.set(entry.id, entry);
      if (marks.review) review.set(entry.id, marks.review);
      if (marks.missed) missed.set(entry.id, true);
      if (marks.checked) checked.set(entry.id, true);
    });
  }

  /** Cała Nauka naraz (przywrócenie kopii) — zastępuje, nie scala. */
  function replaceAll(data: StudyDump): void {
    const d = cleanDump(data);
    transact(() => {
      for (const m of [journal, board, checked, missed, days, rounds, exams, sites, review, custom, siteItems] as Y.Map<unknown>[]) for (const k of Array.from(m.keys())) m.delete(k);
      // Kosz wpisów (`yJournalTrash.ts`) przeżywa wczytanie kopii, więc historia jego wpisów też.
      const trashed = Array.from(doc.getMap<unknown>("studyJournalTrash").keys());
      for (const k of Array.from(versions.keys())) if (!trashed.some((id) => isVersionOf(k, id))) versions.delete(k);
      for (const e of d.journal) writeEntry(e.id, e);
      for (const [k, v] of Object.entries(d.board)) board.set(k, v);
      for (const k of Object.keys(d.checked)) checked.set(k, true);
      for (const k of Object.keys(d.missed)) missed.set(k, true);
      for (const k of d.days) days.set(k, true);
      for (const [k, v] of Object.entries(d.rounds)) rounds.set(k, v);
      for (const [k, v] of Object.entries(d.exams ?? {})) exams.set(k, v);
      // Kopia niesie listy w kartach — do osobnej mapy, karty bez list.
      for (const [k, v] of Object.entries(d.sites)) { migrateCardLists(k, v); writeCard(k, stripLists(v)); }
      for (const [k, v] of Object.entries(d.review)) review.set(k, v);
      for (const [k, v] of Object.entries(d.custom)) custom.set(k, v);
      for (const [k, v] of Object.entries(d.versions ?? {})) versions.set(k, v);
      meta.set("site", d.site);
      if (d.boss) meta.set("boss", d.boss); else meta.delete("boss");
      if (d.group) meta.set("waGroup", d.group); else meta.delete("waGroup");
    });
  }

  /**
   * Dokłada dane z innego źródła (stary zapis w localStorage) bez nadpisywania
   * tego, co już jest w dokumencie — np. wpisów z drugiego telefonu. Wywołana
   * drugi raz z tym samym wejściem niczego nie zmienia. `marker` ląduje w tej
   * samej transakcji co dane: zapisują się na dysk razem albo wcale.
   */
  function mergeIn(data: StudyDump, marker?: string): void {
    const d = cleanDump(data);
    transact(() => {
      if (marker) migrations.set(marker, Date.now());
      for (const e of d.journal) if (!journal.has(e.id)) writeEntry(e.id, e);
      for (const [k, v] of Object.entries(d.board)) if (!board.has(k)) board.set(k, v);
      for (const k of Object.keys(d.checked)) if (!checked.has(k)) checked.set(k, true);
      for (const k of Object.keys(d.missed)) if (!missed.has(k)) missed.set(k, true);
      for (const k of d.days) if (!days.has(k)) days.set(k, true);
      for (const [k, v] of Object.entries(d.exams ?? {})) if (!exams.has(k)) exams.set(k, v);
      for (const [k, v] of Object.entries(d.rounds)) {
        const prev = rounds.get(k);
        if (!prev) { rounds.set(k, v); continue; }
        const best = prev.best === null ? v.best : v.best === null ? prev.best : Math.max(prev.best, v.best);
        if (v.rounds > prev.rounds || best !== prev.best) rounds.set(k, { rounds: Math.max(prev.rounds, v.rounds), best });
      }
      for (const [k, v] of Object.entries(d.sites)) if (!sites.has(k)) { migrateCardLists(k, v); writeCard(k, stripLists(v)); }
      // Karta z nowszą ostatnią odpowiedzią wygrywa.
      for (const [k, v] of Object.entries(d.review)) {
        const prev = cleanCard(review.get(k));
        if (!prev || v.last > prev.last) review.set(k, v);
      }
      for (const [k, v] of Object.entries(d.custom)) if (!custom.has(k)) custom.set(k, v);
      if (!meta.has("site") && d.site) meta.set("site", d.site);
      if (!meta.has("boss") && d.boss) meta.set("boss", d.boss);
      if (!meta.has("waGroup") && d.group) meta.set("waGroup", d.group);
    }, MIGRATION_ORIGIN);
  }

  const isMerged = (marker: string) => migrations.has(marker);

  return {
    get, dump, subscribe, isMerged,
    setColumn, setChecked, clearChecked, restoreChecked, recordRound, recordAnswers, recordExam,
    addEntry, updateEntry, setOrderMarks, setResolved, setSolution, setFault, restoreEntry, removeEntry, setSite, saveSite, setSiteList, seedStages, removeSite, restoreSite, entryVersions, subscribeVersions, setBoss, setGroup,
    addCustom, updateCustom, removeCustom, restoreCustom,
    replaceAll, mergeIn,
  };
}

