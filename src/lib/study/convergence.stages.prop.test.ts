import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYStudy } from "./yStudy";
import type { SiteCard } from "./sites";
import { siteStages, stageProgress, type SiteStage } from "./stages";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność etapów budowy (lista etapów karty budowy: dopisanie, odhaczenie, usunięcie). Projekcja =
 * `dump()` oraz wynik pochodny `stageProgress` — dwa telefony muszą pokazać ten sam postęp i „następny etap”.
 */

type Store = ReturnType<typeof createYStudy>;
type Op =
  | { k: "site"; id: string }
  | { k: "stage"; site: string; id: string; name: string; done: boolean }
  | { k: "rmStage"; site: string; id: string };

const SITES = ["s1", "s2"];
const own = (d: number) => [`g${d}a`, `g${d}b`];
const ALL = [0, 1, 2].flatMap(own);
const card = (id: string): SiteCard => ({ id, name: id === "s1" ? "Lipowa 5" : "Polna 2", address: "", investor: "", created: 1 });

const stages: ConvergenceDomain<Store, Op> = {
  name: "Praca: etapy budowy",
  create: (doc) => createYStudy(doc),
  ops: (device) => fc.oneof(
    { weight: 2, arbitrary: fc.record({ k: fc.constant("site" as const), id: fc.constantFrom(...SITES) }) },
    { weight: 5, arbitrary: fc.record({ k: fc.constant("stage" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Rozdzielacz", "Próba szczelności"), done: fc.boolean() }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmStage" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALL) }) },
  ),
  apply: (y, op) => {
    switch (op.k) {
      case "site": if (!y.dump().sites[op.id]) y.saveSite(card(op.id)); break;
      case "stage": {
        const c = y.dump().sites[op.site];
        if (!c) break;
        const base = siteStages(c);
        const rest = base.filter((s) => s.id !== op.id);
        const next: SiteStage[] = [...rest, { id: op.id, name: op.name, ...(op.done ? { done: 5000 } : {}) }];
        y.setSiteList(op.site, "stage", next, base);
        break;
      }
      case "rmStage": {
        const c = y.dump().sites[op.site];
        if (!c) break;
        const base = siteStages(c);
        y.setSiteList(op.site, "stage", base.filter((s) => s.id !== op.id), base);
        break;
      }
    }
  },
  project: (y) => {
    const d = y.dump();
    return { sites: d.sites, progress: Object.fromEntries(Object.entries(d.sites).map(([id, c]) => [id, stageProgress(siteStages(c))])) };
  },
  invariants: (p) => Object.entries((p as { sites: Record<string, SiteCard> }).sites).flatMap(([id, c]) => {
    const ids = siteStages(c).map((s) => s.id);
    return new Set(ids).size === ids.length ? [] : [`zdublowany etap na ${id}`];
  }),
};

describe("zbieżność Pracy: etapy budowy (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(stages), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: odhaczenie etapu na A równolegle z dopisaniem etapu na B — oba zostają, wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "site", id: "s1" } },
      { k: "op", d: 0, op: { k: "stage", site: "s1", id: "g0a", name: "Rozdzielacz", done: false } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "stage", site: "s1", id: "g0a", name: "Rozdzielacz", done: true } },
      { k: "op", d: 1, op: { k: "stage", site: "s1", id: "g1a", name: "Próba szczelności", done: false } },
    ];
    expect(runScript(stages, steps)).toEqual({ ok: true });
  });
});
