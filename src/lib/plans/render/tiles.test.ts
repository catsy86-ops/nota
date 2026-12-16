import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { imageToScreen, screenToImage, type Viewport } from "../viewport";
import { centerFirst, levelFor, needsDetail, parentOf, TileCache, tileId, tilePixels, tilesFor, tileSpan, visibleRect } from "./tiles";

const arbImage = fc.record({ w: fc.integer({ min: 1, max: 20000 }), h: fc.integer({ min: 1, max: 20000 }) });
const arbView = fc.record({
  scale: fc.double({ min: 0.02, max: 8, noNaN: true }),
  tx: fc.double({ min: -50000, max: 5000, noNaN: true }),
  ty: fc.double({ min: -50000, max: 5000, noNaN: true }),
});
const arbScreen = fc.record({ w: fc.integer({ min: 1, max: 3000 }), h: fc.integer({ min: 1, max: 3000 }) });

describe("siatka kafli planu", () => {
  it("pokrywa widoczną część obrazu bez dziur i bez nakładania, w granicach obrazu — przy każdej skali i przesunięciu", () => {
    fc.assert(fc.property(arbImage, arbView, arbScreen, fc.integer({ min: -6, max: 0 }), (img, v, scr, z) => {
      const rect = visibleRect(v, scr.w, scr.h, img.w, img.h);
      if (!rect) return;
      const span = tileSpan(z);
      // Ogranicza liczbę kafli w teście (na dużych obrazach i niskim poziomie byłoby ich miliony).
      if ((rect.w / span + 2) * (rect.h / span + 2) > 4000) return;
      const tiles = tilesFor(z, rect, img.w, img.h);
      const ids = new Set(tiles.map(tileId));
      expect(ids.size).toBe(tiles.length);
      let area = 0;
      for (const t of tiles) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.x + t.w).toBeLessThanOrEqual(img.w + 1e-6);
        expect(t.y + t.h).toBeLessThanOrEqual(img.h + 1e-6);
        expect(t.w).toBeGreaterThan(0);
        expect(t.h).toBeGreaterThan(0);
        // Część wspólna kafla z widocznym prostokątem — suma musi dać cały prostokąt (siatka się nie nakłada).
        const ix = Math.max(0, Math.min(t.x + t.w, rect.x + rect.w) - Math.max(t.x, rect.x));
        const iy = Math.max(0, Math.min(t.y + t.h, rect.y + rect.h) - Math.max(t.y, rect.y));
        expect(ix * iy).toBeGreaterThan(0);
        area += ix * iy;
      }
      expect(area).toBeCloseTo(rect.w * rect.h, -Math.floor(Math.log10(rect.w * rect.h)) + 6);
    }));
  });

  it("każdy punkt widocznego prostokąta leży w dokładnie jednym kaflu", () => {
    fc.assert(fc.property(arbImage, arbView, arbScreen, fc.integer({ min: -4, max: 0 }), fc.double({ min: 0, max: 0.999, noNaN: true }), fc.double({ min: 0, max: 0.999, noNaN: true }), (img, v, scr, z, fx, fy) => {
      const rect = visibleRect(v, scr.w, scr.h, img.w, img.h);
      if (!rect) return;
      if ((rect.w / tileSpan(z) + 2) * (rect.h / tileSpan(z) + 2) > 4000) return;
      const p = { x: rect.x + rect.w * fx, y: rect.y + rect.h * fy };
      const hits = tilesFor(z, rect, img.w, img.h).filter((t) => p.x >= t.x && p.x < t.x + t.w && p.y >= t.y && p.y < t.y + t.h);
      expect(hits).toHaveLength(1);
    }));
  });

  it("kolejka pobierania zaczyna od kafla w środku widoku", () => {
    const rect = { x: 0, y: 0, w: 1536, h: 512 };
    const order = centerFirst(tilesFor(0, rect, 4000, 4000), rect).map((t) => t.col);
    expect(order[0]).toBe(1);
    expect(order).toHaveLength(3);
  });

  it("widoczny prostokąt to część wspólna okna i obrazu", () => {
    const v: Viewport = { scale: 2, tx: -100, ty: 50 };
    expect(visibleRect(v, 400, 300, 1000, 1000)).toEqual({ x: 50, y: 0, w: 200, h: 125 });
    expect(visibleRect({ scale: 1, tx: 500, ty: 0 }, 400, 300, 100, 100)).toBeNull();
  });

  it("przeliczenie ekran → obraz → ekran wraca do punktu", () => {
    fc.assert(fc.property(arbView, fc.double({ min: -5000, max: 5000, noNaN: true }), fc.double({ min: -5000, max: 5000, noNaN: true }), (v, x, y) => {
      const back = imageToScreen(v, screenToImage(v, { x, y }));
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.y).toBeCloseTo(y, 6);
    }));
  });

  it("poziom: najmniejszy, który nie rozmywa; najwyżej oryginał; kafle tylko powyżej rozdzielczości podkładu", () => {
    expect(levelFor(1)).toBe(0);
    expect(levelFor(0.5)).toBe(-1);
    expect(levelFor(0.3)).toBe(-1);
    expect(levelFor(0.25)).toBe(-2);
    expect(levelFor(6)).toBe(0);
    expect(levelFor(6, 3)).toBe(3);
    // Kopia robocza w połowie rozdzielczości oryginału.
    expect(needsDetail(0.4, 0.5)).toBe(false);
    expect(needsDetail(0.9, 0.5)).toBe(true);
    // Bez kopii roboczej podkład to oryginał — kafle z rastra nic nie dodadzą.
    expect(needsDetail(4, 1)).toBe(false);
    expect(tilePixels({ z: -1, col: 0, row: 0, x: 0, y: 0, w: 1024, h: 300 })).toEqual({ w: 512, h: 150 });
    expect(parentOf({ z: 0, col: 5, row: 2 })).toEqual({ z: -1, col: 2, row: 1, x: 2048, y: 1024 });
  });
});

describe("pamięć kafli (LRU)", () => {
  it("wyrzuca najdawniej używane po przekroczeniu liczby albo bajtów i zwalnia je", () => {
    const freed: string[] = [];
    const c = new TileCache<string>(3, 100, (v) => freed.push(v));
    c.set("a", "A", 10);
    c.set("b", "B", 10);
    c.set("c", "C", 10);
    expect(c.get("a")).toBe("A");
    c.set("d", "D", 10);
    expect(freed).toEqual(["B"]);
    c.set("e", "E", 85);
    expect(c.bytes).toBeLessThanOrEqual(100);
    expect(c.get("e")).toBe("E");
    c.set("e", "E2", 5);
    expect(freed).toContain("E");
    c.clear();
    expect(c.size).toBe(0);
    expect(c.bytes).toBe(0);
  });

  it("nigdy nie przekracza limitów (fast-check)", () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 1, max: 40 })), { maxLength: 200 }), (ops) => {
      const live = new Set<number>();
      let n = 0;
      const c = new TileCache<number>(8, 100, (v) => { live.delete(v); });
      for (const [k, bytes] of ops) {
        const v = n++;
        live.add(v);
        c.set(String(k), v, bytes);
        expect(c.size).toBeLessThanOrEqual(8);
        // Pojedynczy wpis większy niż limit zostaje sam (nie wyrzucamy właśnie dodanego).
        expect(c.bytes <= 100 || c.size === 1).toBe(true);
      }
      expect(live.size).toBe(c.size);
    }));
  });
});
