import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createYPlans } from "./yPlans";
import type { AnalysisProject, PlanMark } from "./model";

// Plan końcowy P5: znaczniki (`a␁pid␁id`) zbiegają się na dwóch urządzeniach — dowolne zapisy, poprawki i usunięcia
// w dowolnej kolejności wymiany dają ten sam stan (wzór `convergence.*.prop.test.ts`).
const project: AnalysisProject = { id: "p1", name: "Plan", image: { ref: "a".repeat(64), type: "image/png", size: 1, w: 2000, h: 1000 }, status: "draft", createdAt: 1, updatedAt: 1 };

type Op = { d: 0 | 1; k: "save"; id: string; x: number; text: string } | { d: 0 | 1; k: "remove"; id: string } | { k: "sync" };

const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ d: fc.constantFrom<0 | 1>(0, 1), k: fc.constant("save" as const), id: fc.constantFrom("m1", "m2", "m3"), x: fc.integer({ min: 0, max: 1999 }), text: fc.constantFrom("", "pion", "przeciek") }) },
  { weight: 2, arbitrary: fc.record({ d: fc.constantFrom<0 | 1>(0, 1), k: fc.constant("remove" as const), id: fc.constantFrom("m1", "m2", "m3") }) },
  { weight: 2, arbitrary: fc.constant({ k: "sync" as const }) },
);

describe("zbieżność znaczników planu (P5)", () => {
  it("dwa urządzenia po wymianie mają te same znaczniki", () => {
    fc.assert(fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
      const docs = [new Y.Doc(), new Y.Doc()];
      const plans = docs.map((d) => createYPlans(d));
      const sync = () => {
        Y.applyUpdate(docs[1], Y.encodeStateAsUpdate(docs[0], Y.encodeStateVector(docs[1])));
        Y.applyUpdate(docs[0], Y.encodeStateAsUpdate(docs[1], Y.encodeStateVector(docs[0])));
      };
      plans[0].createProject(project);
      sync();
      for (const o of ops) {
        if (o.k === "sync") { sync(); continue; }
        if (o.k === "save") {
          const mark: PlanMark = { id: o.id, type: "pin", pts: [o.x, 500], color: "danger", ...(o.text ? { text: o.text } : {}), at: o.x };
          plans[o.d].save("a", "p1", mark);
        } else plans[o.d].remove("a", "p1", o.id);
      }
      sync();
      const norm = (i: number) => [...(plans[i].get("p1")?.marks ?? [])].sort((a, b) => a.id.localeCompare(b.id));
      expect(norm(0)).toEqual(norm(1));
    }));
  });
});
