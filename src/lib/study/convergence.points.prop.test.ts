import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYPoints, type SitePoints } from "./yPoints";
import type { WaterPoint } from "./points";

/**
 * Z-17.9 §3.4, grupa 2/3: zbieżność punktów w pomieszczeniach (podstawa rozliczeń „za punkt”). Projekcja = `dump()`
 * (pomieszczenia i punkty w kolejności interfejsu, punkt bez pomieszczenia ukryty).
 */

type Store = ReturnType<typeof createYPoints>;
type Op =
  | { k: "room"; site: string; id: string; name: string; withPoint: boolean; type: string }
  | { k: "rename"; site: string; id: string; name: string }
  | { k: "rmRoom"; site: string; id: string }
  | { k: "step"; site: string; id: string; steps: number; by: string }
  | { k: "rmPoint"; site: string; id: string };

const SITES = ["s1", "s2"];
const own = (d: number) => [`r${d}a`, `r${d}b`];
const ALLR = [0, 1, 2].flatMap(own);
const ownP = (d: number) => [`q${d}a`, `q${d}b`];
const ALLP = [0, 1, 2].flatMap(ownP);
// Punkt dodany razem z pomieszczeniem ma id wynikające z id pomieszczenia (to samo id w dwóch pomieszczeniach to przeniesienie punktu).
const pointOf = (roomId: string) => `q${roomId.slice(1)}`;
const STEP_NAMES = ["podejscie", "proba", "plyta"] as const;

const points: ConvergenceDomain<Store, Op> = {
  name: "Praca: punkty w pomieszczeniach",
  create: (doc) => createYPoints(doc),
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("room" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Łazienka", "Kuchnia"), withPoint: fc.boolean(), type: fc.constantFrom("umywalka", "prysznic", "wc-stelaz") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rename" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALLR), name: fc.constantFrom("Łazienka", "Kuchnia", "Pralnia") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmRoom" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALLR) }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("step" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALLP), steps: fc.integer({ min: 0, max: 3 }), by: fc.constantFrom("Marek", "Ola") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmPoint" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALLP) }) },
  ),
  apply: (s, op, device) => {
    switch (op.k) {
      case "room": {
        const cur = s.get(op.site);
        const pts: WaterPoint[] = op.withPoint ? [{ id: pointOf(op.id), room: op.id, type: op.type, sides: [], steps: {}, order: cur.points.length + device }] : [];
        s.addRoom(op.site, { id: op.id, name: op.name, order: cur.rooms.length + device }, pts);
        break;
      }
      case "rename": s.patchRoom(op.site, op.id, { name: op.name }); break;
      case "rmRoom": s.removeRoom(op.site, op.id); break;
      case "step": {
        const p = s.get(op.site).points.find((x) => x.id === op.id);
        if (!p) break;
        const steps: WaterPoint["steps"] = {};
        STEP_NAMES.slice(0, op.steps).forEach((n, i) => { steps[n as keyof WaterPoint["steps"]] = 1000 + i; });
        s.savePoint(op.site, { ...p, steps, by: op.by });
        break;
      }
      case "rmPoint": s.removePoint(op.site, op.id); break;
    }
  },
  project: (s) => s.dump(),
  invariants: (p) => Object.entries((p as { sites: Record<string, SitePoints> }).sites).flatMap(([site, d]) => {
    const rooms = new Set(d.rooms.map((r) => r.id));
    const out: string[] = [];
    if (new Set(d.points.map((x) => x.id)).size !== d.points.length) out.push(`zdublowany punkt na ${site}`);
    for (const x of d.points) if (!rooms.has(x.room)) out.push(`punkt ${x.id} bez pomieszczenia na ${site}`);
    return out;
  }),
  // W5: punkt dodany razem z pomieszczeniem nie znika, dopóki nikt nie usunął jego pomieszczenia ani jego samego.
  losses: (history, p) => {
    const sites = (p as { sites: Record<string, SitePoints> }).sites;
    const gone = new Set(history.flatMap(({ op }) => (op.k === "rmRoom" ? [`r|${op.site}|${op.id}`] : op.k === "rmPoint" ? [`p|${op.site}|${op.id}`] : [])));
    return history.flatMap(({ op }) => (op.k === "room" && op.withPoint && !gone.has(`r|${op.site}|${op.id}`) && !gone.has(`p|${op.site}|${pointOf(op.id)}`)
      && !sites[op.site]?.points.some((x) => x.id === pointOf(op.id)) ? [`zniknął punkt ${pointOf(op.id)} na ${op.site}`] : []));
  },
};

describe("zbieżność Pracy: punkty w pomieszczeniach (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(points), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: usunięcie pomieszczenia na A równolegle ze zmianą punktu w nim na B — wynik równy, punkt ukryty", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "room", site: "s1", id: "r0a", name: "Łazienka", withPoint: true, type: "umywalka" } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "rmRoom", site: "s1", id: "r0a" } },
      { k: "op", d: 1, op: { k: "step", site: "s1", id: "q0a", steps: 2, by: "Ola" } },
    ];
    expect(runScript(points, steps)).toEqual({ ok: true });
  });
});
