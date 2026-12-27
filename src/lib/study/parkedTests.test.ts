import { beforeEach, describe, expect, it } from "vitest";
import { clearJournalDraft, getJournalDraft, patchJournalDraft } from "./draft";
import { getParkedTests, parkBareDraftTest, parkTest, sanitizeParked, updateParkedTest } from "./parkedTests";
import { addReading, cancelRun, defaultTest, finishRun, startRun } from "./pressureTest";
import { getRunningTests } from "./runningTest";
import { addJournalEntry, getStudy, removeJournalEntry } from "./store";

const T0 = new Date(2026, 9, 22, 12).getTime();
const run = (at = T0) => startRun(defaultTest("proba-wody"), 6, 30, at);
const entryOf = (id: string) => getStudy().journal.find((e) => e.id === id);

describe("trwająca próba obok szkicu (1.7)", () => {
  beforeEach(() => {
    clearJournalDraft();
    for (const p of getParkedTests()) updateParkedTest(p, cancelRun(p.test));
  });

  it("zamknięcie arkusza z samą próbą zwalnia szkic; szkic z tekstem zostaje", () => {
    patchJournalDraft({ test: run(), topic: "proba-wody", text: "Pion" });
    expect(parkBareDraftTest("Lipowa 5")).toBe(false);
    patchJournalDraft({ text: "" });
    expect(parkBareDraftTest("Lipowa 5", "l")).toBe(true);
    expect(getJournalDraft().test).toBeNull();
    expect(getParkedTests()).toMatchObject([{ site: "Lipowa 5", siteId: "l", topic: "proba-wody" }]);
    expect(getRunningTests()).toHaveLength(1);
  });

  it("wynik próby już przerwanej albo zapisanej nie daje wpisu", () => {
    parkTest({ test: run(), site: "Lipowa 5", topic: "" });
    const [p] = getParkedTests();
    updateParkedTest(p, cancelRun(p.test));
    const before = getStudy().journal.length;
    expect(updateParkedTest(p, finishRun(p.test, 5.9, T0 + 600_000)).kind).toBe("gone");
    expect(getStudy().journal).toHaveLength(before);
  });

  it("próba niewystartowana nie jest odkładana", () => {
    patchJournalDraft({ test: defaultTest("proba-wody") });
    expect(parkBareDraftTest("Lipowa 5")).toBe(false);
  });

  it("odczyt zostaje przy próbie, wynik trafia do zapisanego wpisu bez zmiany jego treści; nieszczelna robi z „Zrobione” problem", () => {
    const entry = addJournalEntry({ site: "Lipowa 5", kind: "ok", topic: null, text: "Pion wody" })!;
    parkTest({ test: run(), site: "Lipowa 5", topic: "", entryId: entry.id });
    expect(updateParkedTest(getParkedTests()[0], addReading(run(), 5.9, T0 + 60_000)).kind).toBe("running");
    const [p] = getParkedTests();
    expect(p.test.readings).toHaveLength(2);
    expect(updateParkedTest(p, finishRun(p.test, 5.9, T0 + 1_800_000)).kind).toBe("saved");
    expect(entryOf(entry.id)).toMatchObject({ text: "Pion wody", kind: "problem", test: { drop: 0.1, minutes: 30, ok: false } });
    expect(getParkedTests()).toEqual([]);
  });

  it("szczelna próba zostawia „Zrobione”, a nieszczelna nie zmienia notatki", () => {
    for (const [kind, end] of [["ok", 6], ["note", 5]] as const) {
      const entry = addJournalEntry({ site: "Lipowa 5", kind, topic: null, text: "Pion" })!;
      parkTest({ test: run(), site: "Lipowa 5", topic: "", entryId: entry.id });
      updateParkedTest(getParkedTests()[0], finishRun(run(), end, T0 + 1_800_000));
      expect(entryOf(entry.id)?.kind).toBe(kind);
    }
  });

  it("wpis usunięty albo z własną próbą: wynik dostaje nowy wpis, nieszczelna to problem", () => {
    const gone = addJournalEntry({ site: "Lipowa 5", kind: "ok", topic: null, text: "x" })!;
    removeJournalEntry(gone.id);
    const own = addJournalEntry({ site: "Lipowa 5", kind: "ok", topic: null, text: "y", test: { ...defaultTest("proba-kan"), ok: true, noResult: undefined } })!;
    for (const id of [gone.id, own.id]) {
      parkTest({ test: run(), site: "Lipowa 5", topic: "proba-wody", entryId: id });
      const out = updateParkedTest(getParkedTests()[0], finishRun(run(), 5, T0 + 1_800_000));
      expect(out).toMatchObject({ kind: "saved", entry: { kind: "problem", site: "Lipowa 5", topic: "proba-wody" } });
    }
    expect(entryOf(own.id)?.test?.medium).toBe("sewer");
  });

  it("dwie próby naraz biegną osobno; przerwanie zdejmuje tylko swoją i nie tworzy wpisu", () => {
    parkTest({ test: run(), site: "A", topic: "" });
    parkTest({ test: run(T0 + 5000), site: "B", topic: "" });
    const before = getStudy().journal.length;
    expect(updateParkedTest(getParkedTests()[0], cancelRun(run())).kind).toBe("cancelled");
    expect(getParkedTests().map((p) => p.site)).toEqual(["B"]);
    expect(getStudy().journal).toHaveLength(before);
  });

  it("zepsuty zapis odpada", () => {
    expect(sanitizeParked([], "x")).toEqual([]);
    expect(sanitizeParked([], [null, { test: defaultTest("x") }, { test: run(), site: 5 }])).toMatchObject([{ site: "", topic: "" }]);
  });
});
