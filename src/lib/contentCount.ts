import { journalFields } from "@/lib/study/journalFields";

type DocLike = { getMap(name: string): { size: number; forEach(cb: (value: unknown, key: string) => void): void } };

/** Ile treści ma dokument: notatki i osobno Praca (wpisy, karty budów) z długami. */
export interface ContentCount { notes: number; other: number; total: number }

/**
 * Jedna miara „czy coś tu jest” dla kopii i ostrzeżeń o utracie. Same notatki nie wystarczą: kto używa tylko Pracy,
 * nie dostawał ani przypomnienia o kopii, ani ostrzeżenia, że dane zniknęły. Typ dokumentu strukturalny, bez `yjs`.
 */
export function countContent(doc: DocLike): ContentCount {
  const notes = doc.getMap("notes").size;
  const other = doc.getMap("studyJournal").size + doc.getMap("studySites").size + doc.getMap("debts").size;
  return { notes, other, total: notes + other };
}

/** Działy spoza `countContent`, które też są treścią użytkownika. Bez ustawień, rejestrów i znaczników migracji. */
const OTHER_MAPS = [
  "shiftDays", "shiftPatterns", "supplements", "supplementLog", "trainingLog", "trainingPlans", "weightEntries", "bodyMeasures",
  "dietMeals", "plans", "canvases", "clients", "studyPoints", "studyMeasure", "studyInvoices", "studyJobs", "studyBilling",
];

/**
 * Czy jest coś poza notatkami, Pracą i długami (np. sam Grafik). Osobno, a nie w `countContent`: setki dni grafiku
 * zasłoniłyby w `looksLost` zniknięcie dziennika z budowy.
 */
export function hasOtherContent(doc: DocLike): boolean {
  if (OTHER_MAPS.some((name) => doc.getMap(name).size > 0)) return true;
  let extra = false;
  doc.getMap("shiftSchedules").forEach((_v, id) => { if (doc.getMap(`${id}:shiftDays`).size > 0) extra = true; });
  return extra;
}

/** Najstarszy wpis z budowy — od niego liczy się zaległość pierwszej kopii, gdy nie ma notatek. */
export function oldestWorkAt(doc: DocLike): number | null {
  let min = Infinity;
  doc.getMap("studyJournal").forEach((e) => {
    const at = (journalFields(e) as { at?: unknown } | null)?.at;
    if (typeof at === "number" && at > 0 && at < min) min = at;
  });
  return Number.isFinite(min) ? min : null;
}

/** Od tylu pozycji spadek o ponad połowę jest podejrzany; mniejsza baza zmienia się tak przy zwykłym sprzątaniu. */
const SHRINK_MIN = 10;

type Size = Pick<ContentCount, "notes" | "total">;

/**
 * Czy stan wygląda na utratę danych wobec poprzedniej kopii: nic nie zostało albo ubyło ponad połowę notatek lub ponad
 * połowę reszty. Osobno, bo duży dziennik z budowy zasłaniał zniknięcie wszystkich notatek (i odwrotnie).
 */
export function looksLost(before: Size, now: Size, min = SHRINK_MIN): boolean {
  const shrunk = (a: number, b: number) => a >= min && b < a / 2;
  return (before.total > 0 && now.total === 0) || shrunk(before.notes, now.notes) || shrunk(before.total - before.notes, now.total - now.notes);
}
