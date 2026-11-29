import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYKits } from "./yKits";
import type { Kit } from "./kits";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność zestawów materiału. Projekcja = `get()` (lista w kolejności interfejsu i znacznik `own`).
 * Uwaga: `save` nadaje `order` z zegara (`Date.now()`), więc nowy zestaw ma tę samą kolejność tylko przy równym czasie —
 * zestaw wymusza rozstrzyganie remisów po `id`, a kolejność z zegara nie jest porównywana między przebiegami.
 */

type Store = { y: ReturnType<typeof createYKits>; removed: Kit[] };
type Op =
  | { k: "save"; id: string; name: string; qty: number }
  | { k: "remove"; id: string }
  | { k: "restore" };

const own = (d: number) => [`k${d}a`, `k${d}b`];
const ALL = [0, 1, 2].flatMap(own);

const kits: ConvergenceDomain<Store, Op> = {
  name: "Praca: zestawy materiału",
  create: (doc) => ({ y: createYKits(doc), removed: [] }),
  ops: (device) => fc.oneof(
    { weight: 4, arbitrary: fc.record({ k: fc.constant("save" as const), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Podejście", "Zestaw"), qty: fc.constantFrom(1, 2, 5) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("remove" as const), id: fc.constantFrom(...ALL, "kit-umywalka") }) },
    { weight: 1, arbitrary: fc.constant({ k: "restore" } as Op) },
  ),
  apply: (s, op) => {
    const y = s.y;
    switch (op.k) {
      case "save": y.save({ id: op.id, name: op.name, fittings: [{ name: "Kolano 16", qty: op.qty }], pipes: [] }); break;
      case "remove": { const r = y.remove(op.id); if (r) s.removed.push(r); break; }
      case "restore": { const r = s.removed.pop(); if (r) y.save(r); break; }
    }
  },
  project: (s) => s.y.get(),
  invariants: (p) => {
    const { kits: list } = p as { kits: Kit[] };
    return new Set(list.map((k) => k.id)).size === list.length ? [] : ["zdublowany zestaw"];
  },
};

describe("zbieżność Pracy: zestawy materiału (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(kits), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: dwa telefony dodają zestaw o tej samej nazwie — wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "save", id: "k0a", name: "Zestaw", qty: 1 } },
      { k: "op", d: 1, op: { k: "save", id: "k1a", name: "Zestaw", qty: 2 } },
    ];
    expect(runScript(kits, steps)).toEqual({ ok: true });
  });
});
