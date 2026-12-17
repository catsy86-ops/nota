import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { blockCounts, chainSegments } from "./vectorRoutes";
import { PLAN_ROUTE_POINTS_MAX } from "./model";

describe("trasy z warstwy (P8)", () => {
  it("łączy odcinki o wspólnych końcach w kolejności i kierunku dowolnym, zdejmuje punkty na prostej", () => {
    // L: (0,0)–(50,0)–(100,0)–(100,80), drugi odcinek odwrócony, osobna kreska daleko.
    const segs = new Float32Array([50, 0, 100, 0, 0, 0, 50, 0, 100, 80, 100, 0, 500, 500, 510, 500]);
    expect(chainSegments(segs, 1)).toEqual([[0, 0, 100, 0, 100, 80], [500, 500, 510, 500]]);
    expect(chainSegments(segs, 1, 50)).toEqual([[0, 0, 100, 0, 100, 80]]);
  });

  it("każdy odcinek trafia do dokładnie jednej trasy, trasy w limicie punktów (fuzz)", () => {
    const pt = fc.integer({ min: 0, max: 20 }).map((v) => v * 10);
    fc.assert(fc.property(fc.array(fc.tuple(pt, pt, pt, pt), { maxLength: 60 }), (raw) => {
      const segs = new Float32Array(raw.flat());
      const routes = chainSegments(segs, 1);
      for (const r of routes) {
        expect(r.length % 2).toBe(0);
        expect(r.length / 2).toBeLessThanOrEqual(PLAN_ROUTE_POINTS_MAX);
        expect(r.length).toBeGreaterThanOrEqual(4);
      }
    }));
  });

  it("długa polilinia dzielona po limicie punktów ze wspólnym punktem na styku", () => {
    const n = PLAN_ROUTE_POINTS_MAX + 50;
    const segs: number[] = [];
    for (let i = 0; i < n; i++) segs.push(i * 10, (i % 2) * 10, (i + 1) * 10, ((i + 1) % 2) * 10);
    const routes = chainSegments(new Float32Array(segs), 1);
    expect(routes.length).toBe(2);
    expect(routes[0].slice(-2)).toEqual(routes[1].slice(0, 2));
  });

  it("liczniki bloków od najczęstszego", () => {
    expect(blockCounts([{ name: "ZAWOR" }, { name: "WC" }, { name: "ZAWOR" }])).toEqual([{ name: "ZAWOR", count: 2 }, { name: "WC", count: 1 }]);
  });
});
