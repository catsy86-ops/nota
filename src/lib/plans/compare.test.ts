import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { apply, defaultAlign, pixelDiff, segmentDiff, similarity, transformSegments } from "./compare";
import { cleanAlign } from "./model";

const seg = fc.tuple(...Array.from({ length: 4 }, () => fc.integer({ min: 0, max: 400 }))).map((v) => v.map((x) => x * 2));
const segs = fc.array(seg, { maxLength: 40 }).map((l) => new Float32Array(l.flat()));
const sortFlat = (f: Float32Array) => {
  const out: string[] = [];
  for (let i = 0; i < f.length; i += 4) out.push([f[i], f[i + 1], f[i + 2], f[i + 3]].join(","));
  return out.sort();
};

describe("porównanie wersji (P7)", () => {
  it("diff(A, A) jest pusty; diff(A, B) to diff(B, A) z zamienionymi dodanymi i usuniętymi (fuzz)", () => {
    fc.assert(fc.property(segs, segs, (a, b) => {
      const self = segmentDiff(a, a);
      expect(self.added.length + self.removed.length).toBe(0);
      const ab = segmentDiff(a, b), ba = segmentDiff(b, a);
      expect(sortFlat(ab.added)).toEqual(sortFlat(ba.removed));
      expect(sortFlat(ab.removed)).toEqual(sortFlat(ba.added));
    }));
  });

  it("odwrócona linia to ta sama linia; jedna nowa linia — jedna dodana", () => {
    const a = new Float32Array([0, 0, 100, 0, 5, 5, 50, 50]);
    const b = new Float32Array([100, 0, 0, 0]);
    const d = segmentDiff(a, b);
    expect([...d.added]).toEqual([5, 5, 50, 50]);
    expect(d.removed.length).toBe(0);
    expect(d.same).toBe(1);
  });

  it("podobieństwo z dwóch par przenosi punkty; domyślne wyrównanie skaluje szerokość", () => {
    const m = similarity({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 120 })!;
    expect(apply(m, 0, 0).map((v) => Math.round(v))).toEqual([100, 100]);
    expect(apply(m, 10, 0).map((v) => Math.round(v))).toEqual([100, 120]);
    expect(apply(m, 5, 0).map((v) => Math.round(v))).toEqual([100, 110]);
    expect(similarity({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
    expect(defaultAlign({ w: 100, h: 50 }, { w: 100, h: 50 })).toEqual([1, 0, 0, 1, 0, 0]);
    expect(defaultAlign({ w: 200, h: 100 }, { w: 100, h: 50 })).toEqual([2, 0, 0, 2, 0, 0]);
    expect([...transformSegments(new Float32Array([1, 2, 3, 4]), [2, 0, 0, 2, 0, 0])]).toEqual([2, 4, 6, 8]);
  });

  it("różnica pikseli: ciemny tylko w bieżącym — zielony, tylko w drugim — czerwony", () => {
    const px = (...v: number[]) => new Uint8ClampedArray(v);
    const out = pixelDiff(px(0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255), px(255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255));
    expect([...out]).toEqual([22, 163, 74, 255, 220, 38, 38, 255, 0, 0, 0, 0]);
  });

  it("wyrównanie z obcych danych: skończone liczby, rozsądna skala (fuzz)", () => {
    fc.assert(fc.property(fc.anything(), (raw) => {
      const a = cleanAlign(raw);
      if (a) expect(a.m.every(Number.isFinite)).toBe(true);
    }));
    expect(cleanAlign({ to: "p2", m: [1, 0, 0, 1, 5, 5] })).toEqual({ to: "p2", m: [1, 0, 0, 1, 5, 5] });
    expect(cleanAlign({ to: "p2", m: [0, 0, 0, 0, 0, 0] })).toBeNull();
    expect(cleanAlign({ to: "p2", m: [1e5, 0, 0, 1e5, 0, 0] })).toBeNull();
  });
});
