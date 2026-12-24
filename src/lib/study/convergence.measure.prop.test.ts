import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { cleanCircuit, type CircuitTest, type SiteMeasure } from "./measure";
import { createYMeasure } from "./yMeasure";

/** Zbieżność pomiarów instalacji: dwie osoby mierzą i wpisują naraz. Projekcja = `dump()`. */

type Store = ReturnType<typeof createYMeasure>;
type Op =
  | { k: "add"; site: string; id: string; name: string }
  | { k: "patch"; site: string; id: string; patch: Partial<CircuitTest> }
  | { k: "rm"; site: string; id: string }
  | { k: "head"; site: string; person: string | undefined; meter: string };

const SITES = ["s1", "s2"];
const own = (d: number) => [`c${d}a`, `c${d}b`];
const ALL = [0, 1, 2].flatMap(own);

const measure: ConvergenceDomain<Store, Op> = {
  name: "Praca: pomiary instalacji",
  create: (doc) => createYMeasure(doc),
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("add" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Gniazda", "Światło") }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("patch" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALL), patch: fc.constantFrom<Partial<CircuitTest>[]>({ pe: 0.35 }, { iso: 500, isoOver: true }, { iso: undefined }, { verdict: "ok" }, { polarity: false }) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rm" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALL) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("head" as const), site: fc.constantFrom(...SITES), person: fc.constantFrom("Jan", undefined), meter: fc.constantFrom("MPI", "") }) },
  ),
  apply: (s, op, device) => {
    switch (op.k) {
      case "add": s.saveCircuits(op.site, [{ id: op.id, order: s.get(op.site).circuits.length + device, name: op.name }]); break;
      case "patch": s.patchCircuit(op.site, op.id, op.patch); break;
      case "rm": s.removeCircuit(op.site, op.id); break;
      case "head": s.patchHead(op.site, { person: op.person, meter: op.meter }); break;
    }
  },
  project: (s) => s.dump(),
  invariants: (p) => Object.entries((p as { sites: Record<string, SiteMeasure> }).sites).flatMap(([site, d]) => {
    const out: string[] = [];
    if (new Set(d.circuits.map((x) => x.id)).size !== d.circuits.length) out.push(`zdublowany obwód na ${site}`);
    for (const x of d.circuits) if (JSON.stringify(cleanCircuit(x)) !== JSON.stringify(x)) out.push(`obwód ${x.id} poza kształtem`);
    return out;
  }),
  // Dodany obwód nie znika, dopóki ktoś go nie usunie.
  losses: (history, p) => {
    const sites = (p as { sites: Record<string, SiteMeasure> }).sites;
    const gone = new Set(history.flatMap(({ op }) => (op.k === "rm" ? [`${op.site}|${op.id}`] : [])));
    return history.flatMap(({ op }) => (op.k === "add" && !gone.has(`${op.site}|${op.id}`) && !sites[op.site]?.circuits.some((x) => x.id === op.id) ? [`zniknął obwód ${op.id} na ${op.site}`] : []));
  },
};

describe("zbieżność Pracy: pomiary instalacji (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(measure), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: wynik wpisany na B równolegle z usunięciem obwodu na A — ten sam stan na obu", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "add", site: "s1", id: "c0a", name: "Gniazda" } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "rm", site: "s1", id: "c0a" } },
      { k: "op", d: 1, op: { k: "patch", site: "s1", id: "c0a", patch: { pe: 0.35 } } },
    ];
    expect(runScript(measure, steps)).toEqual({ ok: true });
  });
});
