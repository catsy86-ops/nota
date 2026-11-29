import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYVan } from "./yVan";
import { vanStock, type VanEvent, type VanItem } from "./van";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność materiału w aucie (pozycje, inwentaryzacje, przyjęcia, wybór źródła na budowie).
 * Projekcja = stan (`get()`) oraz `vanStock` dla każdej pozycji — dwa telefony muszą pokazać ten sam stan i „do dokupienia”.
 */

type Store = { y: ReturnType<typeof createYVan>; removed: { item: VanItem; events: VanEvent[] }[] };
type Op =
  | { k: "item"; id: string; name: string; min: number | undefined; order: number }
  | { k: "event"; item: string; id: string; kind: VanEvent["kind"]; qty: number; at: number }
  | { k: "rmEvent"; item: string; id: string }
  | { k: "rmItem"; id: string }
  | { k: "restore" }
  | { k: "supply"; site: string; supply: "site" | "van" };

const own = (d: number) => [`v${d}a`, `v${d}b`];
const ALLI = [0, 1, 2].flatMap(own);
const ownE = (d: number) => [`e${d}a`, `e${d}b`, `e${d}c`];
const ALLE = [0, 1, 2].flatMap(ownE);

const van: ConvergenceDomain<Store, Op> = {
  name: "Praca: materiał w aucie",
  create: (doc) => ({ y: createYVan(doc), removed: [] }),
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("item" as const), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Rura", "Złączka"), min: fc.constantFrom<number | undefined>(undefined, 5), order: fc.constantFrom(1, 2, 2) }) },
    { weight: 4, arbitrary: fc.record({ k: fc.constant("event" as const), item: fc.constantFrom(...ALLI), id: fc.constantFrom(...ownE(device)), kind: fc.constantFrom<VanEvent["kind"]>("count", "in"), qty: fc.constantFrom(0, 3, 10), at: fc.constantFrom(2000, 3000, 3000) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmEvent" as const), item: fc.constantFrom(...ALLI), id: fc.constantFrom(...ALLE) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmItem" as const), id: fc.constantFrom(...ALLI) }) },
    { weight: 1, arbitrary: fc.constant({ k: "restore" } as Op) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("supply" as const), site: fc.constantFrom("s1", "s2"), supply: fc.constantFrom<"site" | "van">("site", "van") }) },
  ),
  apply: (s, op) => {
    const y = s.y;
    switch (op.k) {
      case "item": y.saveItem({ id: op.id, name: op.name, unit: "szt.", ...(op.min !== undefined ? { min: op.min } : {}), at: 1000, order: op.order } as VanItem); break;
      case "event": y.addEvent({ id: op.id, item: op.item, kind: op.kind, qty: op.qty, at: op.at }); break;
      case "rmEvent": y.removeEvent({ item: op.item, id: op.id }); break;
      case "rmItem": { const r = y.removeItem(op.id); if (r) s.removed.push(r); break; }
      case "restore": { const r = s.removed.pop(); if (r) y.restoreItem(r); break; }
      case "supply": y.setSiteSupply(op.site, op.supply); break;
    }
  },
  project: (s) => {
    const st = s.y.get();
    return { state: st, stock: st.items.map((i) => vanStock(i, st.events, [])) };
  },
  invariants: (p) => {
    const { state } = p as { state: { items: VanItem[]; events: VanEvent[] } };
    const ids = new Set(state.items.map((i) => i.id));
    return [
      ...(ids.size === state.items.length ? [] : ["zdublowana pozycja"]),
      ...state.events.flatMap((e) => (ids.has(e.item) ? [] : [`zdarzenie ${e.id} bez pozycji ${e.item}`])),
    ];
  },
};

describe("zbieżność Pracy: materiał w aucie (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(van), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: usunięcie pozycji na A równolegle z przyjęciem na B — wynik równy, zdarzenie nie liczy się bez pozycji", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "item", id: "v0a", name: "Rura", min: 5, order: 1 } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "rmItem", id: "v0a" } },
      { k: "op", d: 1, op: { k: "event", item: "v0a", id: "e1a", kind: "in", qty: 3, at: 3000 } },
    ];
    expect(runScript(van, steps)).toEqual({ ok: true });
  });
});
