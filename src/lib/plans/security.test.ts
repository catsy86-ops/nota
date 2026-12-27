import { describe, expect, it } from "vitest";
import { mayLeaveDevice, sizeCappedRefsIn } from "./planRefs";
import { checkStoredPlanImage } from "./imageSniff";
import fc from "fast-check";
import { cleanPlanImage, cleanSource, PLAN_PDF_BYTES_MAX, PLAN_PDF_PAGES_MAX } from "./model";
import { joinPolylines } from "./detect/lines";

const png = (w: number, h: number, size = 100) => {
  const b = new Uint8Array(Math.max(size, 33));
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b.buffer;
};

describe("Plany — poprawki po przeglądzie bezpieczeństwa", () => {
  it("W1: bajty spod klucza planu ponad 2 MB nie wychodzą z urządzenia, niezależnie od rozmiaru w danych", () => {
    const plan = new Set(["a".repeat(64)]);
    expect(mayLeaveDevice("a".repeat(64), 1_000_000, plan)).toBe(true);
    expect(mayLeaveDevice("a".repeat(64), 5_000_000, plan)).toBe(false);
    // Zwykłe zdjęcie spoza planów — tylko limit peera.
    expect(mayLeaveDevice("b".repeat(64), 5_000_000, plan)).toBe(true);
    expect(mayLeaveDevice("b".repeat(64), 25 * 1024 * 1024, plan)).toBe(false);
  });

  it("podpis klienta (P2.4) też ma limit 2 MB: obca karta nie wymusi wysłania dużego pliku", () => {
    const sig = "c".repeat(64);
    const maps: Record<string, Map<string, unknown>> = {
      studySites: new Map([["s1", { signature: { image: sig, name: "Jan", at: 1 } }]]),
    };
    const doc = { getMap: (name: string) => maps[name] ?? new Map() };
    const capped = sizeCappedRefsIn(doc);
    expect(capped.has(sig)).toBe(true);
    // Zdjęcie miernika (E4) ma ten sam limit.
    const meter = { getMap: (name: string) => new Map(name === "studyMeasure" ? [["c\u0001s1\u0001o1", { photo: sig }]] : []) };
    expect(sizeCappedRefsIn(meter).has(sig)).toBe(true);
    expect(mayLeaveDevice(sig, 50_000, capped)).toBe(true);
    expect(mayLeaveDevice(sig, 5_000_000, capped)).toBe(false);
  });

  it("W2: zapisane bajty sprawdzane przed dekodowaniem — bomba, zły typ i niezgodne wymiary odpadają", () => {
    expect(checkStoredPlanImage(png(1600, 900), { w: 1600, h: 900 })).toMatchObject({ w: 1600, h: 900 });
    // Obrót EXIF: przeglądarka zamienia boki — też pasuje.
    expect(checkStoredPlanImage(png(900, 1600), { w: 1600, h: 900 })).not.toBeNull();
    // Mały plik, który rozpakowałby się do 50 000 × 50 000 px.
    expect(checkStoredPlanImage(png(50_000, 50_000), { w: 50_000, h: 50_000 })).toBeNull();
    expect(checkStoredPlanImage(png(1600, 900), { w: 800, h: 450 })).toBeNull();
    expect(checkStoredPlanImage(new TextEncoder().encode("<svg onload=alert(1)>").buffer as ArrayBuffer)).toBeNull();
    expect(cleanPlanImage({ ref: "a".repeat(64), type: "image/png", size: 1, w: 12_000, h: 12_000 })).toBeUndefined();
  });

  it("D1: łączenie odcinków jest liniowe — 10 000 kawałków rury w ułamku sekundy", () => {
    const pieces = Array.from({ length: 10_000 }, (_, i) => ({ pts: [i * 10, 0, i * 10 + 9, 0], length: 9, confidence: 0.5 }));
    // Pomieszana kolejność: łączenie nie może zależeć od tego, że kawałki leżą po kolei.
    pieces.sort((a, b) => ((a.pts[0] * 7919) % 10007) - ((b.pts[0] * 7919) % 10007));
    const t0 = performance.now();
    const joined = joinPolylines(pieces, 2);
    // Próg z zapasem na pełny przebieg równoległy: wersja kwadratowa trwałaby tu dziesiątki sekund.
    expect(performance.now() - t0).toBeLessThan(5000);
    expect(joined).toHaveLength(1);
    expect(joined[0].length).toBeCloseTo(99_999, 0);
  });

  it("P3: źródło PDF z obcych danych — tylko poprawny kształt, strona w zakresie, rozmiary skończone (fuzz)", () => {
    fc.assert(fc.property(fc.anything(), (raw) => {
      const s = cleanSource(raw);
      if (!s) return;
      expect(s.kind).toBe("pdf");
      expect(s.ref).toMatch(/^[0-9a-f]{64}$/);
      if (s.kind !== "pdf") return;
      expect(Number.isInteger(s.page) && s.page >= 1 && s.page <= s.pages && s.pages <= PLAN_PDF_PAGES_MAX).toBe(true);
      expect(Number.isFinite(s.pageW) && Number.isFinite(s.pageH) && s.pageW >= 1 && s.pageH >= 1).toBe(true);
      expect(s.size >= 0 && s.size <= PLAN_PDF_BYTES_MAX).toBe(true);
      expect(Object.keys(s).sort()).toEqual(["kind", "page", "pageH", "pageW", "pages", "ref", "size"]);
    }));
    const ok = { kind: "pdf", ref: "a".repeat(64), size: 10, page: 1, pages: 2, pageW: 842, pageH: 595 };
    expect(cleanSource(ok)).toEqual(ok);
    expect(cleanSource({ ...ok, kind: "dxf" })).toBeNull();
    expect(cleanSource({ ...ok, page: 3 })).toBeNull();
    expect(cleanSource({ ...ok, page: 1.5 })).toBeNull();
    expect(cleanSource({ ...ok, pages: PLAN_PDF_PAGES_MAX + 1, page: 1 })).toBeNull();
    expect(cleanSource({ ...ok, pageW: Infinity })).toBeNull();
    expect(cleanSource({ ...ok, pageW: 1e9 })).toBeNull();
    expect(cleanSource({ ...ok, ref: "../x" })).toBeNull();
    expect(cleanSource({ ...ok, extra: "<script>" })).toEqual(ok);
  });
});

describe("Plany P6 — źródło DXF i warstwy z obcych danych", () => {
  it("cleanSource (dxf) i cleanLayers: tylko poprawny kształt, skończone liczby, limity (fuzz)", async () => {
    const { cleanSource: clean, cleanLayers, PLAN_LAYERS_MAX } = await import("./model");
    fc.assert(fc.property(fc.anything(), (raw) => {
      const s = clean(raw);
      if (s?.kind === "dxf") {
        expect([s.minX, s.minY, s.w, s.h].every(Number.isFinite)).toBe(true);
        expect(s.w > 0 && s.h > 0).toBe(true);
        expect(Object.keys(s).sort()).toEqual(["h", "kind", "minX", "minY", "ref", "size", "units", "w"]);
      }
      const l = cleanLayers(raw);
      if (l) expect(l.length <= PLAN_LAYERS_MAX && l.every((n) => typeof n === "string" && n.length >= 1 && n.length <= 255)).toBe(true);
    }));
    const ok = { kind: "dxf", ref: "b".repeat(64), size: 10, minX: -5, minY: 0, w: 20000, h: 12000, units: 4 };
    expect(clean(ok)).toEqual(ok);
    expect(clean({ ...ok, w: 0 })).toBeNull();
    expect(clean({ ...ok, minX: Infinity })).toBeNull();
    expect(clean({ ...ok, units: 99 })).toEqual({ ...ok, units: 0 });
    expect(cleanLayers({ hidden: ["ZW", "", 5, "ZW", "x".repeat(300)] })).toEqual(["ZW"]);
  });
});
