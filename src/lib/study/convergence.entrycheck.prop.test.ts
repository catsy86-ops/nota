import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYEntryCheck } from "./yEntryCheck";
import type { CheckItem } from "./entryCheck";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność odhaczeń listy przed wejściem na budowę (odhaczenia dnia pod kluczem budowa+dzień,
 * własna lista punktów jako jedna wartość). Projekcja = `dump()` (lista punktów i odhaczenia dni, posortowane po budowie i dniu).
 */

type Store = ReturnType<typeof createYEntryCheck>;
type Op =
  | { k: "record"; site: string; day: string; done: string[]; at: number | undefined }
  | { k: "items"; items: CheckItem[] | null };

const SITES = ["s1", "s2"];
const DAYS = ["2026-11-10", "2026-11-11", "2026-11-12"];
const IDS = ["a", "b", "c"];

const entryCheck: ConvergenceDomain<Store, Op> = {
  name: "Praca: lista przed wejściem",
  create: (doc) => createYEntryCheck(doc),
  ops: () => fc.oneof(
    { weight: 5, arbitrary: fc.record({ k: fc.constant("record" as const), site: fc.constantFrom(...SITES), day: fc.constantFrom(...DAYS), done: fc.subarray(IDS), at: fc.constantFrom<number | undefined>(undefined, 1000, 2000) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("items" as const), items: fc.constantFrom<CheckItem[] | null>(null, [{ id: "k-1", text: "Klucze" }], [{ id: "k-1", text: "Klucze" }, { id: "k-2", text: "Rękawice" }]) }) },
  ),
  apply: (s, op) => {
    if (op.k === "record") s.setRecord({ site: op.site, day: op.day, done: op.done, ...(op.at !== undefined ? { at: op.at } : {}) });
    else s.setItems(op.items);
  },
  project: (s) => {
    const d = s.dump();
    return { ...d, records: [...d.records].sort((a, b) => a.site.localeCompare(b.site) || a.day.localeCompare(b.day)) };
  },
  invariants: (p) => {
    const { records } = p as { records: { site: string; day: string }[] };
    return new Set(records.map((r) => `${r.site}|${r.day}`)).size === records.length ? [] : ["zdublowane odhaczenia dnia"];
  },
};

describe("zbieżność Pracy: lista przed wejściem (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(entryCheck), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: ten sam dzień odhaczony na dwóch telefonach — wynik równy (ostatni zapis wygrywa w całości)", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "record", site: "s1", day: "2026-11-11", done: ["a"], at: 1000 } },
      { k: "op", d: 1, op: { k: "record", site: "s1", day: "2026-11-11", done: ["b"], at: 2000 } },
    ];
    expect(runScript(entryCheck, steps)).toEqual({ ok: true });
  });
});
