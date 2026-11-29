import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYPricing } from "./yPricing";
import type { QuoteTemplate } from "./quoteTemplates";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność cenników (robocizna, ceny kształtek, szablony wycen) — od nich zależą kwoty w wycenach.
 * Uwaga (zachowanie zapisane, nie błąd): `setLabor` zapisuje cały cennik robocizny jak dawne `setPricing` — brakujące pozycje
 * znikają, więc dwa telefony zmieniające cennik równolegle mogą się nawzajem „usunąć”; zestaw sprawdza zbieżność, nie brak strat.
 */

type Store = { y: ReturnType<typeof createYPricing>; removed: QuoteTemplate[] };
type Op =
  | { k: "addLabor"; id: string; name: string; price: number; createdAt: number }
  | { k: "rmLabor"; id: string }
  | { k: "material"; key: string; price: number | null }
  | { k: "template"; id: string; name: string; createdAt: number }
  | { k: "rmTemplate"; id: string }
  | { k: "restore" };

const own = (d: number) => [`p${d}a`, `p${d}b`];
const ALL = [0, 1, 2].flatMap(own);
const ownT = (d: number) => [`t${d}a`, `t${d}b`];
const ALLT = [0, 1, 2].flatMap(ownT);

const pricing: ConvergenceDomain<Store, Op> = {
  name: "Praca: cenniki i szablony",
  create: (doc) => ({ y: createYPricing(doc), removed: [] }),
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("addLabor" as const), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Wymiana baterii", "Montaż WC"), price: fc.constantFrom(100, 250), createdAt: fc.constantFrom(1000, 2000, 2000) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmLabor" as const), id: fc.constantFrom(...ALL) }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("material" as const), key: fc.constantFrom("kolano 16", "trojnik 16"), price: fc.constantFrom<number | null>(3.5, 7, null) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("template" as const), id: fc.constantFrom(...ownT(device)), name: fc.constantFrom("Łazienka", "Kuchnia"), createdAt: fc.constantFrom(1000, 2000, 2000) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmTemplate" as const), id: fc.constantFrom(...ALLT) }) },
    { weight: 1, arbitrary: fc.constant({ k: "restore" } as Op) },
  ),
  apply: (s, op) => {
    const y = s.y;
    switch (op.k) {
      case "addLabor": {
        const items = y.labor().items.filter((i) => i.id !== op.id);
        y.setLabor({ items: [...items, { id: op.id, name: op.name, price: op.price, pointType: "H-4", createdAt: op.createdAt }] });
        break;
      }
      case "rmLabor": y.setLabor({ items: y.labor().items.filter((i) => i.id !== op.id) }); break;
      case "material": y.setMaterial(op.key, op.price); break;
      case "template": y.saveTemplate({ id: op.id, name: op.name, items: [{ kind: "labor", name: "robocizna", qty: 1, unit: "usł.", price: 100 }], createdAt: op.createdAt }); break;
      case "rmTemplate": { const r = y.removeTemplate(op.id); if (r) s.removed.push(r); break; }
      case "restore": { const r = s.removed.pop(); if (r) y.saveTemplate(r); break; }
    }
  },
  project: (s) => s.y.dump(),
  invariants: (p) => {
    const d = p as { labor: { id: string }[]; templates: { id: string }[] };
    return [
      ...(new Set(d.labor.map((i) => i.id)).size === d.labor.length ? [] : ["zdublowana pozycja cennika"]),
      ...(new Set(d.templates.map((t) => t.id)).size === d.templates.length ? [] : ["zdublowany szablon"]),
    ];
  },
};

describe("zbieżność Pracy: cenniki i szablony (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(pricing), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: ta sama cena kształtki ustawiona różnie na dwóch telefonach — wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "material", key: "kolano 16", price: 3.5 } },
      { k: "op", d: 1, op: { k: "material", key: "kolano 16", price: 7 } },
    ];
    expect(runScript(pricing, steps)).toEqual({ ok: true });
  });
});
