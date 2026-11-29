import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYBilling } from "./yBilling";
import { billingStatement, type BillingMode } from "./billing";

/**
 * Z-17.9 §3.4, grupa 2: zbieżność rozliczeń budów (sposoby, stawki, ryczałty, wpłaty). Projekcja = `dump()` oraz wynik
 * pochodny `billingStatement` (pieniądze!) dla stałego wejścia — dwa telefony muszą pokazać tę samą kwotę do zapłaty.
 */

type Store = ReturnType<typeof createYBilling>;
type Op =
  | { k: "modes"; site: string; modes: BillingMode[] }
  | { k: "rate"; site: string; type: string | null; amount: number | null }
  | { k: "lump"; site: string; amount: number | null }
  | { k: "stage"; site: string; stage: string; amount: number | null }
  | { k: "pay"; site: string; id: string; day: string; amount: number }
  | { k: "unpay"; site: string; id: string };

const SITES = ["s1", "s2"];
const own = (d: number) => [`p${d}a`, `p${d}b`, `p${d}c`];
const ALL = [0, 1, 2].flatMap(own);
const AMOUNTS = [0, 50, 100, 250];
const modesOf = (): BillingMode[][] => [["hours"], ["points"], ["hours", "points"], ["hours", "lump"]] as BillingMode[][];

const billing: ConvergenceDomain<Store, Op> = {
  name: "Praca: rozliczenia",
  create: (doc) => createYBilling(doc),
  ops: (device) => fc.oneof(
    { weight: 1, arbitrary: fc.record({ k: fc.constant("modes" as const), site: fc.constantFrom(...SITES), modes: fc.constantFrom(...modesOf()) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("rate" as const), site: fc.constantFrom(...SITES), type: fc.constantFrom<string | null>(null, "t1", "t2"), amount: fc.constantFrom<number | null>(...AMOUNTS, null) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("lump" as const), site: fc.constantFrom(...SITES), amount: fc.constantFrom<number | null>(...AMOUNTS, null) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("stage" as const), site: fc.constantFrom(...SITES), stage: fc.constantFrom("g1", "g2"), amount: fc.constantFrom<number | null>(...AMOUNTS, null) }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("pay" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...own(device)), day: fc.constantFrom("2026-11-01", "2026-11-02"), amount: fc.constantFrom(50, 100, 250) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("unpay" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALL) }) },
  ),
  apply: (s, op) => {
    switch (op.k) {
      case "modes": s.setModes(op.site, op.modes); break;
      case "rate": s.setPointRate(op.site, op.type, op.amount); break;
      case "lump": s.setLump(op.site, op.amount); break;
      case "stage": s.setStageAmount(op.site, op.stage, op.amount); break;
      case "pay": s.addPayment(op.site, { id: op.id, day: op.day, amount: op.amount }); break;
      case "unpay": s.removePayment(op.site, op.id); break;
    }
  },
  project: (s) => ({
    dump: s.dump(),
    statements: SITES.map((site) => billingStatement({
      billing: s.get(site), rate: 100, minutes: 120, unsplit: 0,
      points: [{ type: "t1", done: true }, { type: "t2", done: true }, { type: "t1", done: false }],
      stages: [{ id: "g1", name: "A" }, { id: "g2", name: "B" }],
      typeLabel: (id) => id,
    })),
  }),
  invariants: (p) => {
    const { dump } = p as { dump: { sites: Record<string, { payments: { id: string }[] }> } };
    return Object.entries(dump.sites).flatMap(([site, b]) => (new Set(b.payments.map((x) => x.id)).size === b.payments.length ? [] : [`zdublowana wpłata na budowie ${site}`]));
  },
  // Wpłata, której nikt nie cofnął, nie może zniknąć (W5); klucz `site|id` jest dodany raz na telefon (id z przestrzeni urządzenia).
  losses: (history, p) => {
    const dump = (p as { dump: { sites: Record<string, { payments: { id: string }[] }> } }).dump;
    const removed = new Set(history.flatMap((h) => (h.op.k === "unpay" ? [`${h.op.site}|${h.op.id}`] : [])));
    return history.flatMap((h) => (h.op.k === "pay" && !removed.has(`${h.op.site}|${h.op.id}`) && !dump.sites[h.op.site]?.payments.some((x) => x.id === h.op.id)
      ? [`zniknęła wpłata ${h.op.id} na ${h.op.site}`] : []));
  },
};

describe("zbieżność Pracy: rozliczenia (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(billing), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: ta sama wpłata dodana i cofnięta równolegle na dwóch telefonach — wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "pay", site: "s1", id: "p0a", day: "2026-11-01", amount: 100 } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 1, op: { k: "unpay", site: "s1", id: "p0a" } },
      { k: "op", d: 0, op: { k: "pay", site: "s1", id: "p0b", day: "2026-11-02", amount: 50 } },
    ];
    expect(runScript(billing, steps)).toEqual({ ok: true });
  });
});
