import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { clearJournalDraft, draftHasContent, getJournalDraft } from "./draft";
import type { JournalEntry } from "./journalEntry";
import { addJournalEntry, attachEntryTest, getStudy, siteDirectoryOf } from "./store";
import { cleanTest, isRunning, testVerdict, type PressureTest } from "./pressureTest";

/**
 * Krok 1.7: trwająca próba szczelności odłożona ze szkicu wpisu, żeby przez 30 minut próby dało się zapisywać inne
 * wpisy. Tylko na tym urządzeniu. Wynik trafia do wpisu, z którego próba wyszła, albo do nowego.
 */
export interface ParkedTest {
  test: PressureTest & { startedAt: number };
  site: string;
  siteId?: string;
  topic: string;
  /** Wpis zapisany w trakcie próby; brak = próba bez wpisu. */
  entryId?: string;
}

const str = (v: unknown, max: number) => (typeof v === "string" && v ? v.slice(0, max) : undefined);

export function sanitizeParked(_defaults: ParkedTest[], stored: unknown): ParkedTest[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((raw: Partial<ParkedTest> | null) => {
    const test = cleanTest(raw?.test);
    if (!raw || !test || test.startedAt === undefined) return [];
    const siteId = str(raw.siteId, 200), entryId = str(raw.entryId, 64);
    return [{ test: { ...test, startedAt: test.startedAt }, site: str(raw.site, 200) ?? "", topic: str(raw.topic, 64) ?? "", ...(siteId ? { siteId } : {}), ...(entryId ? { entryId } : {}) }];
  });
}

const store = createPersistedStore<ParkedTest[]>(PRACA.runningTests, [], { merge: sanitizeParked });

export const useParkedTests = () => store.use();
export const getParkedTests = () => store.get();

const without = (startedAt: number) => store.get().filter((p) => p.test.startedAt !== startedAt);

/** Odkłada trwającą próbę; ta sama próba (ten sam start) nie dubluje się. */
export function parkTest(p: Omit<ParkedTest, "test"> & { test: PressureTest }): void {
  const { startedAt } = p.test;
  if (startedAt === undefined) return;
  store.set([...without(startedAt), { ...p, test: { ...p.test, startedAt } }]);
}

/** Zamknięcie arkusza, w którym jest tylko trwająca próba: szkic zostaje pusty na następny wpis. */
export function parkBareDraftTest(site: string, siteId?: string): boolean {
  const d = getJournalDraft();
  if (!d.test || !isRunning(d.test) || d.kind !== "ok" || d.geo || d.at !== null || d.stage || d.point || draftHasContent({ ...d, test: null })) return false;
  parkTest({ test: d.test, site, siteId, topic: d.topic });
  clearJournalDraft();
  return true;
}

export type ParkedOutcome = { kind: "running" } | { kind: "gone" } | { kind: "cancelled" } | { kind: "saved"; entry: JournalEntry } | { kind: "failed" };

/** Zmiana z minutnika: odczyt zostaje przy próbie, przerwanie ją zdejmuje, a wynik zapisuje się we wpisie. */
export function updateParkedTest(parked: ParkedTest, next: PressureTest): ParkedOutcome {
  const { startedAt } = parked.test;
  // Spóźnione „Zakończ mimo to” z dymku: próba już przerwana albo zapisana nie może dać drugiego wpisu.
  if (!store.get().some((p) => p.test.startedAt === startedAt)) return { kind: "gone" };
  if (isRunning(next)) { parkTest({ ...parked, test: next }); return { kind: "running" }; }
  if (!next.readings?.length) { store.set(without(startedAt)); return { kind: "cancelled" }; }
  const site = siteDirectoryOf(getStudy()).find((s) => s.id === parked.siteId)?.name ?? parked.site;
  const verdict = testVerdict(next);
  const entry = (parked.entryId ? attachEntryTest(parked.entryId, next) : null)
    ?? addJournalEntry({ site, kind: verdict === "nieszczelna" ? "problem" : verdict ? "ok" : "note", topic: parked.topic || null, text: "", test: next });
  if (!entry) return { kind: "failed" };
  store.set(without(startedAt));
  return { kind: "saved", entry };
}
