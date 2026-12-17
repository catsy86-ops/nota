import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { angleAt, formatMeasure, measure, pathLength, polygonArea } from "./measure";
import { buildSnapIndex, intersect, polylineSegments, snapPoint } from "./snap";
import { cleanMark } from "./model";

const pt = fc.double({ min: -2000, max: 2000, noNaN: true });
const poly = fc.array(fc.tuple(pt, pt), { minLength: 3, maxLength: 12 }).map((ps) => ps.flat());

describe("pomiary", () => {
  it("prostokąt 100×50: pole 5000, obwód 300; kąt prosty 90°", () => {
    const r = measure("area", [0, 0, 100, 0, 100, 50, 0, 50]);
    expect(r.area).toBe(5000);
    expect(r.length).toBe(300);
    expect(measure("angle", [10, 0, 0, 0, 0, 10]).angle).toBeCloseTo(90, 9);
    expect(formatMeasure("area", r, 0.01)).toBe("0,50 m² · obwód 3,00 m");
    expect(formatMeasure("length", { length: 120 }, null)).toBe("120 px (bez skali)");
  });

  it("pole nie zmienia się przy przesunięciu i obrocie (fuzz)", () => {
    fc.assert(fc.property(poly, pt, pt, fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), (p, dx, dy, a) => {
      const c = Math.cos(a), s = Math.sin(a);
      const moved = p.map((v, i) => (i % 2 === 0 ? p[i] * c - p[i + 1] * s + dx : p[i - 1] * s + p[i] * c + dy));
      expect(polygonArea(moved)).toBeCloseTo(polygonArea(p), 3);
    }));
  });

  it("ścieżka = suma odcinków; kąt w [0, 180] (fuzz)", () => {
    fc.assert(fc.property(poly, (p) => {
      let sum = 0;
      for (let i = 2; i < p.length; i += 2) sum += pathLength([p[i - 2], p[i - 1], p[i], p[i + 1]]);
      expect(pathLength(p)).toBeCloseTo(sum, 6);
      const a = angleAt(p[0], p[1], p[2], p[3], p[4], p[5]);
      expect(a === null || (a >= 0 && a <= 180)).toBe(true);
    }));
  });
});

describe("przyciąganie", () => {
  const index = buildSnapIndex(polylineSegments([[0, 0, 100, 0], [50, -50, 50, 50]]));

  it("koniec przed środkiem i przecięciem; najbliższy punkt na linii", () => {
    expect(snapPoint([index], { x: 97, y: 2 }, 10)).toEqual({ x: 100, y: 0, kind: "end" });
    expect(snapPoint([index], { x: 52, y: 3 }, 10)?.kind).toBe("mid");
    expect(snapPoint([index], { x: 75, y: 4 }, 10)).toMatchObject({ x: 75, y: 0, kind: "nearest" });
    expect(snapPoint([index], { x: 300, y: 300 }, 10)).toBeNull();
  });

  it("bez trafienia — kierunek co 15° od poprzedniego punktu", () => {
    const r = snapPoint([index], { x: 400, y: 404 }, 10, { x: 300, y: 300 })!;
    expect(r.kind).toBe("angle");
    expect(r.x - 300).toBeCloseTo(r.y - 300, 6);
  });

  it("wynik zawsze w promieniu; przecięcie symetryczne (fuzz)", () => {
    const seg = fc.tuple(pt, pt, pt, pt);
    fc.assert(fc.property(fc.array(seg, { minLength: 1, maxLength: 20 }), pt, pt, fc.double({ min: 1, max: 50, noNaN: true }), (segs, x, y, r) => {
      const idx = buildSnapIndex(new Float32Array(segs.flat()));
      const s = snapPoint([idx], { x, y }, r);
      if (s) expect(Math.hypot(s.x - x, s.y - y)).toBeLessThanOrEqual(r + 1e-6);
      if (segs.length >= 2) {
        const a = intersect(segs[0], segs[1]), b = intersect(segs[1], segs[0]);
        expect(a === null).toBe(b === null);
        if (a && b) { expect(a[0]).toBeCloseTo(b[0], 3); expect(a[1]).toBeCloseTo(b[1], 3); }
      }
    }));
  });
});

describe("znacznik z obcych danych (cleanMark)", () => {
  it("tylko poprawny kształt; pomiar ma minimum punktów; nic poza znanymi polami (fuzz)", () => {
    fc.assert(fc.property(fc.anything(), (raw) => {
      const m = cleanMark(raw);
      if (!m) return;
      expect(m.pts.length % 2).toBe(0);
      expect(m.pts.every(Number.isFinite)).toBe(true);
      expect(Object.keys(m).every((k) => ["id", "type", "pts", "shape", "text", "color", "entryId", "at"].includes(k))).toBe(true);
    }));
    const ok = { id: "m1", type: "measure", shape: "area", pts: [0, 0, 10, 0, 10, 10], at: 1 };
    expect(cleanMark(ok)).toEqual(ok);
    expect(cleanMark({ ...ok, pts: [0, 0, 10, 0] })).toBeNull();
    expect(cleanMark({ ...ok, color: "#ff0000" })).toEqual(ok);
    expect(cleanMark({ ...ok, type: "html" })).toBeNull();
    expect(cleanMark({ ...ok, shape: "length", pts: [0, 0, 1, 1, 2, 2] })?.pts).toEqual([0, 0, 1, 1]);
  });
});

describe("edycja punktów trasy", () => {
  it("wstawienie w połowie odcinka, przy ostatnim — przed nim; usunięcie nie schodzi poniżej 2 punktów", async () => {
    const { insertPoint, deletePoint } = await import("./routeEdit");
    expect(insertPoint([0, 0, 10, 0, 10, 10], 0)).toEqual({ pts: [0, 0, 5, 0, 10, 0, 10, 10], index: 1 });
    expect(insertPoint([0, 0, 10, 0], 1)).toEqual({ pts: [0, 0, 5, 0, 10, 0], index: 1 });
    expect(deletePoint([0, 0, 5, 0, 10, 0], 1)).toEqual([0, 0, 10, 0]);
    expect(deletePoint([0, 0, 10, 0], 0)).toEqual([0, 0, 10, 0]);
  });
});
