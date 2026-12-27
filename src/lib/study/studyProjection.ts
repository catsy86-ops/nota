import { useMemo, useSyncExternalStore } from "react";
import { CHECKLIST, QUESTIONS, TOPICS, type ChecklistItem, type Question } from "./content";
import { CALC_QUESTIONS } from "./calcQuestions";
import { cleanCustomList, questionOptions, type CustomEntry } from "./custom";
import { yStudy } from "./data";
import { cleanCard, type ReviewCard } from "./srs";
import { cleanBoss, cleanGroup } from "./boss";
import { cleanSite, entrySiteId, siteDirectory, type SiteCard, type SiteInfo } from "./sites";
import { cleanShortagesCounted } from "./shortages";
import { cleanEntry, entryOldestFirst, SITE_MAX, type JournalEntry } from "./journalEntry";
import { type Column, type StudyState } from "./studyDump";
import { cleanExam, keepLatestExams, type ExamResult } from "./exam";
import { structuralShare } from "@/lib/structuralShare";

/**
 * Projekcja Nauki dla widoków (H0.2, z `store.ts`): stan z dokumentu przefiltrowany przez materiał
 * (`sanitizeStudy`), listy materiału z własnymi wpisami i spis budów. Akcje importują stąd, nie ze
 * `store.ts` (fasada), żeby nie było cyklu.
 */

const isColumn = (v: unknown): v is Column => v === "todo" || v === "doing" || v === "done";

/**
 * D10: gotowy wpis widoku na oczyszczony wpis z dokumentu. Niezmieniony wpis oddaje tę samą referencję bez liczenia,
 * więc `structuralShare` porównuje go jednym `Object.is`. Wpisów widoku nikt nie zmienia w miejscu.
 */
const shown = new WeakMap<object, { base: JournalEntry | null; entry?: JournalEntry }>();

/** 2.8: to samo dla kart budów: oczyszczona karta i liczba braków ponad limit na kartę z dokumentu. */
const shownCards = new WeakMap<object, { card: SiteCard | null; dropped: number }>();
function shownCard(raw: unknown): { card: SiteCard | null; dropped: number } {
  if (!raw || typeof raw !== "object") return { card: null, dropped: 0 };
  let memo = shownCards.get(raw);
  if (!memo) shownCards.set(raw, memo = { card: cleanSite(raw), dropped: cleanShortagesCounted((raw as { shortages?: unknown }).shortages).dropped });
  return memo;
}

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Zostawia tylko znane klucze i poprawne wartości — uszkodzony zapis nie psuje widoku. */
export function sanitizeStudy(defaults: StudyState, stored: unknown): StudyState {
  if (!stored || typeof stored !== "object") return defaults;
  const s = stored as Partial<StudyState>;
  const topicIds = new Set(TOPICS.map((t) => t.id));
  const board: Record<string, Column> = {};
  for (const [id, col] of Object.entries(s.board ?? {})) {
    if (topicIds.has(id) && isColumn(col) && col !== "todo") board[id] = col;
  }
  // Własne wpisy (N5) walidowane tu, bo tylko tu znane są tematy; potem liczą się jak materiał.
  // Własne tematy (P4.6) są celem pytań i punktów obok wbudowanych; sam temat nie ma pola `topic`.
  const list = cleanCustomList(s.custom);
  const ownIds = new Set(list.flatMap((e) => (e.kind === "topic" ? [e.id] : [])));
  const custom = list.filter((e) => e.kind === "topic" || topicIds.has(e.topic) || ownIds.has(e.topic));
  const lists = studyLists(custom);
  const itemIds = new Set(lists.checklist.map((c) => c.id));
  const checked: Record<string, true> = {};
  for (const [id, v] of Object.entries(s.checked ?? {})) if (v === true && itemIds.has(id)) checked[id] = true;
  const best = typeof s.bestPercent === "number" && s.bestPercent >= 0 && s.bestPercent <= 100 ? Math.round(s.bestPercent) : null;
  const rounds = typeof s.rounds === "number" && s.rounds >= 0 ? Math.floor(s.rounds) : 0;
  const questionIds = new Set(lists.questions.map((q) => q.id));
  const missed: Record<string, true> = {};
  for (const [id, v] of Object.entries(s.missed ?? {})) if (v === true && questionIds.has(id)) missed[id] = true;
  const sites: Record<string, SiteCard> = {};
  for (const [id, raw] of Object.entries(s.sites ?? {})) {
    const { card } = shownCard(raw);
    if (card && card.id === id) sites[id] = card;
  }
  const journal: JournalEntry[] = [];
  for (const raw of Array.isArray(s.journal) ? s.journal : []) {
    if (!raw || typeof raw !== "object") continue;
    // Kształt wpisu i pustość liczy `cleanEntry` (ta sama reguła co w kopii i dokumencie). Tu dochodzi
    // tylko filtr materiału: temat i odhaczenia muszą istnieć. Wpis z odhaczeniami bez punktu zostaje jako zapis.
    let memo = shown.get(raw);
    if (!memo) shown.set(raw, memo = { base: cleanEntry(raw) });
    const { base, entry: prev } = memo;
    if (!base) continue;
    const topic = base.topic && topicIds.has(base.topic) ? base.topic : null;
    const checkedIds = base.checked.filter((id) => itemIds.has(id));
    // Każdy wpis z budową ma `siteId`, a nazwę — aktualną z karty.
    const siteId = entrySiteId(base);
    const siteName = siteId && sites[siteId] ? sites[siteId].name : base.site;
    if (!prev || prev.topic !== topic || prev.site !== siteName || !sameIds(prev.checked, checkedIds)) {
      memo.entry = { ...base, topic, checked: checkedIds, site: siteName, ...(siteId ? { siteId } : {}) };
    }
    journal.push(memo.entry!);
  }
  journal.sort(entryOldestFirst);
  const site = typeof s.site === "string" ? s.site.slice(0, SITE_MAX) : "";
  const lastDay = typeof s.lastDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.lastDay) ? s.lastDay : null;
  const streak = lastDay && typeof s.streak === "number" && s.streak >= 1 ? Math.floor(s.streak) : 0;
  const review: Record<string, ReviewCard> = {};
  for (const [id, raw] of Object.entries(s.review ?? {})) {
    const card = questionIds.has(id) ? cleanCard(raw) : null;
    if (card) review[id] = card;
  }
  const exams = keepLatestExams((Array.isArray(s.exams) ? s.exams : []).map(cleanExam).filter((e): e is ExamResult => e !== null));
  return { board, checked, bestPercent: best, rounds, missed, journal, site, sites, streak, lastDay, review, boss: cleanBoss(s.boss), group: cleanGroup(s.group), custom, exams,
    days: Array.isArray(s.days) ? s.days.filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) : [] };
}

/** Materiał G-HEAT i własne wpisy razem — to widzą listy, quiz, tablica i dziennik. */
export function studyLists(custom: readonly CustomEntry[]): { checklist: ChecklistItem[]; questions: Question[] } {
  const checklist: ChecklistItem[] = [...CHECKLIST];
  const questions: Question[] = [...QUESTIONS, ...CALC_QUESTIONS];
  for (const e of custom) {
    if (e.kind === "item") checklist.push({ id: e.id, topic: e.topic, text: e.text });
    else if (e.kind === "question") questions.push({ id: e.id, topic: e.topic, question: e.question, options: questionOptions(e), explanation: e.explanation });
  }
  return { checklist, questions };
}

/** Listy z materiału i własnych wpisów; ta sama referencja, dopóki zmienią się własne wpisy. */
export function useStudyLists() {
  const custom = useStudySlice(customOf);
  return useMemo(() => studyLists(custom), [custom]);
}

const customOf = (s: StudyState) => s.custom;

/** Braki ponad limit na budowę — liczone z surowego dokumentu, zanim `cleanSite` je przytnie. */
function droppedShortages(sites: Readonly<Record<string, SiteCard>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, card] of Object.entries(sites)) {
    const d = shownCard(card).dropped;
    if (d > 0) out[id] = d;
  }
  return out;
}

const DEFAULTS: StudyState = { board: {}, checked: {}, bestPercent: null, rounds: 0, missed: {}, journal: [], site: "", sites: {}, streak: 0, lastDay: null, review: {}, boss: null, group: null, days: [], custom: [] };

let lastRaw: StudyState | null = null;
let lastClean: StudyState = DEFAULTS;

/**
 * Projekcja dokumentu przefiltrowana przez materiał; ta sama referencja, dopóki dokument się nie zmieni.
 * P3.1: niezmienione pola, wpisy i karty budów zachowują referencje z poprzedniej projekcji
 * (`structuralShare`) — zapis wpisu nie „zmienia” kart budów ani tablicy Nauki dla selektorów.
 */
export function getStudy(): StudyState {
  const raw = yStudy.get();
  if (raw !== lastRaw) { lastRaw = raw; lastClean = structuralShare(lastClean, { ...sanitizeStudy(DEFAULTS, raw), shortagesDropped: droppedShortages(raw.sites) }); }
  return lastClean;
}

/** Cały stan Pracy — przerysowuje przy każdej zmianie dokumentu. Gdy potrzebne jest jedno pole, lepszy `useStudySlice`. */
export const useStudy = () => useSyncExternalStore(yStudy.subscribe, getStudy);

/**
 * P3.1: wycinek stanu — komponent przerysowuje się tylko, gdy zmieni się wynik `select`.
 * `select` ma zwracać pole stanu albo inną wartość o stałej referencji (nie nowy obiekt czy tablicę).
 */
export function useStudySlice<T>(select: (s: StudyState) => T): T {
  return useSyncExternalStore(yStudy.subscribe, () => select(getStudy()));
}
export const useStudyJournal = () => useStudySlice(journalOf);
export const useStudySites = () => useStudySlice(sitesOf);
const journalOf = (s: StudyState) => s.journal;
const sitesOf = (s: StudyState) => s.sites;

/** P2.3 Poprzednie wersje wpisów (id wpisu → od najnowszej); ta sama referencja do zmiany historii. */
export const useEntryVersions = () => useSyncExternalStore(yStudy.subscribeVersions, yStudy.entryVersions);

let lastDir: { sites: StudyState["sites"]; journal: StudyState["journal"]; dir: SiteInfo[] } | null = null;

/**
 * Spis budów (`siteDirectory`) liczony raz na parę karty + dziennik — dziennik, arkusz, karta i wejście
 * dzielą jeden wynik, a zmiana tablicy Nauki czy quizu go nie przelicza (P3.1).
 */
export function siteDirectoryOf(s: StudyState): SiteInfo[] {
  if (lastDir?.sites !== s.sites || lastDir.journal !== s.journal) {
    lastDir = { sites: s.sites, journal: s.journal, dir: shareDirectory(lastDir?.dir ?? [], siteDirectory(s.sites, s.journal)) };
  }
  return lastDir.dir;
}

/** 2.8: budowa bez zmian zostaje tym samym obiektem, także gdy zmieniła miejsce na liście; lista bez zmian — tą samą listą. */
function shareDirectory(prev: SiteInfo[], next: SiteInfo[]): SiteInfo[] {
  const byId = new Map(prev.map((x) => [x.id, x] as const));
  const out = next.map((x) => structuralShare(byId.get(x.id), x));
  return out.length === prev.length && out.every((x, i) => x === prev[i]) ? prev : out;
}

/** Spis budów bieżącego stanu; ta sama referencja, dopóki nie zmienią się karty budów ani dziennik. */
export const useSiteDirectory = () => useStudySlice(siteDirectoryOf);
