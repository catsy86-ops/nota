import { describe, expect, it } from "vitest";
import { countContent, hasOtherContent, looksLost, oldestWorkAt } from "./contentCount";

const doc = (maps: Record<string, Record<string, unknown>>) => ({ getMap: (name: string) => new Map(Object.entries(maps[name] ?? {})) });

/** Kroki 1.C i 1.D: zabezpieczenia przed utratą liczą też Pracę. */
describe("countContent", () => {
  it("liczy notatki, wpisy, budowy i długi", () => {
    expect(countContent(doc({}))).toEqual({ notes: 0, other: 0, total: 0 });
    expect(countContent(doc({ notes: { a: 1 }, studyJournal: { b: 1, c: 1 }, studySites: { d: 1 }, debts: { e: 1 } }))).toEqual({ notes: 1, other: 4, total: 5 });
  });
  it("Grafik (także drugi) i trening to też treść, rejestr grafików i znaczniki — nie", () => {
    expect(hasOtherContent(doc({}))).toBe(false);
    expect(hasOtherContent(doc({ shiftSchedules: { b: {} }, shiftMigrations: { x: 1 }, notes: { a: 1 } }))).toBe(false);
    expect(hasOtherContent(doc({ shiftDays: { "2026-12-01": 1 } }))).toBe(true);
    expect(hasOtherContent(doc({ shiftSchedules: { b: {} }, "b:shiftDays": { "2026-12-01": 1 } }))).toBe(true);
    expect(hasOtherContent(doc({ trainingLog: { a: 1 } }))).toBe(true);
  });
  it("najstarszy wpis z budowy", () => {
    expect(oldestWorkAt(doc({}))).toBeNull();
    expect(oldestWorkAt(doc({ studyJournal: { a: { at: 500 }, b: { at: 200 }, c: { at: "x" } } }))).toBe(200);
  });
  it("utrata: zero po czymkolwiek albo spadek o ponad połowę od 10 pozycji", () => {
    const n = (notes: number, other = 0) => ({ notes, total: notes + other });
    expect(looksLost(n(0), n(0))).toBe(false);
    expect(looksLost(n(3), n(0))).toBe(true);
    expect(looksLost(n(4), n(1))).toBe(false);
    expect(looksLost(n(20), n(9))).toBe(true);
    expect(looksLost(n(20), n(10))).toBe(false);
    // Duża Praca nie zasłania zniknięcia notatek ani odwrotnie.
    expect(looksLost(n(100, 300), n(0, 300))).toBe(true);
    expect(looksLost(n(100, 30), n(100, 0))).toBe(true);
  });
});
