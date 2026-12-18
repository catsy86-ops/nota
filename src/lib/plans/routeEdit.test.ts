import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { deletePoint, insertPoint } from "./routeEdit";

/** Trasa: 2–12 punktów o współrzędnych na siatce 0,1 px (jak zapis tras). */
const arbRoute = fc.array(fc.integer({ min: -50_000, max: 50_000 }).map((v) => v / 10), { minLength: 4, maxLength: 24 })
  .filter((a) => a.length % 2 === 0);

describe("edycja punktów trasy (Fala 0.4)", () => {
  it("wstawienie dodaje dokładnie jeden punkt w połowie odcinka, reszta bez zmian (fast-check)", () => {
    fc.assert(fc.property(arbRoute, fc.nat(), (pts, raw) => {
      const n = pts.length / 2;
      const i = raw % n;
      const { pts: out, index } = insertPoint(pts, i);
      expect(out.length).toBe(pts.length + 2);
      expect(index).toBeGreaterThanOrEqual(1);
      expect(index).toBeLessThan(n);
      const a = index - 1;
      expect(out[index * 2]).toBeCloseTo((pts[a * 2] + pts[a * 2 + 2]) / 2, 0);
      expect(out[index * 2 + 1]).toBeCloseTo((pts[a * 2 + 1] + pts[a * 2 + 3]) / 2, 0);
      // Usunięcie wstawionego punktu przywraca trasę co do wartości.
      expect(deletePoint(out, index)).toEqual(pts);
    }));
  });

  it("przy ostatnim punkcie nowy punkt idzie przed nim (koniec trasy się nie przesuwa)", () => {
    const { pts, index } = insertPoint([0, 0, 10, 0, 10, 10], 2);
    expect(index).toBe(2);
    expect(pts.slice(-2)).toEqual([10, 10]);
  });

  it("usunięcie nigdy nie schodzi poniżej dwóch punktów; indeks spoza trasy niczego nie zmienia (fast-check)", () => {
    fc.assert(fc.property(arbRoute, fc.integer({ min: -3, max: 30 }), (pts, i) => {
      const out = deletePoint(pts, i);
      expect(out.length).toBeGreaterThanOrEqual(4);
      if (i < 0 || i >= pts.length / 2 || pts.length === 4) expect(out).toEqual(pts);
      else expect(out.length).toBe(pts.length - 2);
      expect(insertPoint(pts, i < 0 || i >= pts.length / 2 ? i : -1).pts).toEqual(pts);
    }));
  });

  it("nie zmienia tablicy wejściowej (stan trasy w edytorze)", () => {
    const pts = Object.freeze([0, 0, 4, 0, 4, 4]) as readonly number[];
    insertPoint(pts, 0);
    deletePoint(pts, 1);
    expect(pts).toEqual([0, 0, 4, 0, 4, 4]);
  });
});
