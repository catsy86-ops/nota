import { describe, expect, it } from "vitest";
import { pinsForEntry, plansForSite, withFaultStates, withoutDeadLinks } from "./pinIndex";

const SEP = "\u0001";
const docOf = (entries: Record<string, unknown>) => ({ getMap: () => ({ forEach: (cb: (v: unknown, k: string) => void) => Object.entries(entries).forEach(([k, v]) => cb(v, k)) }) });

describe("pinsForEntry", () => {
  const doc = docOf({
    [`p${SEP}A`]: { name: "Parter", siteId: "s1", updatedAt: 5 },
    [`a${SEP}A${SEP}m1`]: { type: "pin", entryId: "e1" },
    [`a${SEP}A${SEP}m2`]: { type: "cloud", entryId: "e1" },
    [`a${SEP}A${SEP}m3`]: { type: "pin", entryId: "e2" },
    [`a${SEP}GONE${SEP}m4`]: { type: "pin", entryId: "e1" },
  });

  it("znajduje tylko pinezki wpisu w istniejących analizach", () => {
    expect(pinsForEntry("e1", doc)).toEqual([{ pid: "A", markId: "m1" }]);
    expect(pinsForEntry("", doc)).toEqual([]);
    expect(pinsForEntry("brak", doc)).toEqual([]);
  });
});

describe("plansForSite", () => {
  it("zwraca analizy budowy od najnowszej, z numerem wersji", () => {
    const doc = docOf({
      [`p${SEP}A`]: { name: "Parter", siteId: "s1", updatedAt: 5, rev: 2 },
      [`p${SEP}B`]: { name: "Piętro", siteId: "s1", updatedAt: 9 },
      [`p${SEP}C`]: { name: "Inna", siteId: "s2", updatedAt: 99 },
      [`a${SEP}A${SEP}m1`]: { type: "pin" },
    });
    expect(plansForSite("s1", doc)).toEqual([{ pid: "B", name: "Piętro" }, { pid: "A", name: "Parter", rev: 2 }]);
    expect(plansForSite("", doc)).toEqual([]);
  });
});

describe("withoutDeadLinks (Fala 1, 1.12)", () => {
  const marks = [{ id: "1", entryId: "e1" }, { id: "2", entryId: "usuniety" }, { id: "3" }];

  it("pinezka wskazująca nieistniejący wpis wygląda na niepołączoną, reszta bez zmian", () => {
    const out = withoutDeadLinks(marks, new Set(["e1"]));
    expect(out.map((m) => m.entryId)).toEqual(["e1", undefined, undefined]);
    expect(marks[1].entryId).toBe("usuniety");
  });

  it("gdy wszystkie wpisy żyją, zwraca tę samą tablicę (bez zbędnego renderu)", () => {
    expect(withoutDeadLinks(marks, new Set(["e1", "usuniety"]))).toBe(marks);
  });
});
describe("withFaultStates (PL1)", () => {
  const marks = [{ id: "a", entryId: "e1", color: "primary" as const }, { id: "b", entryId: "e2" }, { id: "c", color: "info" as const }, { id: "d", entryId: "wpis" }];
  const states = new Map([["e1", "fixing" as const], ["e2", "fixed" as const]]);

  it("koloruje tylko pinezki usterek, reszta zostaje", () => {
    expect(withFaultStates(marks, states, false).map((m) => m.color)).toEqual(["warning", "success", "info", undefined]);
  });
  it("ukrywa naprawione; bez usterek zwraca tę samą tablicę", () => {
    expect(withFaultStates(marks, states, true).map((m) => m.id)).toEqual(["a", "c", "d"]);
    expect(withFaultStates(marks, new Map(), true)).toBe(marks);
  });
});
