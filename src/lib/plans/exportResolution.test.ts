import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { defaultResolution, EXPORT_MAX_PIXELS, EXPORT_MAX_SIDE, exportResolutions } from "./exportResolution";
import type { PlanSource } from "./model";

/** A3 poziomo (1190,55 × 841,89 pt) z rastrem 4756 px — jak w e2e `plans-pdf`. */
const a3: PlanSource = { kind: "pdf", ref: "r", size: 1, page: 1, pages: 1, pageW: 1190.55, pageH: 841.89 };
const a3Image = { w: 4756, h: 3363 };

describe("rozdzielczość eksportu (Fala 0.2)", () => {
  it("PDF A3: podkład, 150 i 300 DPI w pełnym rozmiarze; 600 DPI ponad limit jako „Maks.”", () => {
    const opts = exportResolutions(a3Image, 4096 / 4756, a3, true);
    expect(opts.map((o) => o.label)).toEqual(["Podkład", "150 DPI", "300 DPI", "Maks."]);
    const dpi300 = opts.find((o) => o.id === "dpi300")!;
    // 1190,55 pt = 16,54 cala → 4961 px przy 300 DPI.
    expect(dpi300.w).toBe(4961);
    expect(dpi300.dpi).toBe(300);
    expect(dpi300.capped).toBe(false);
    const max = opts[3];
    expect(max.capped).toBe(true);
    expect(max.w * max.h).toBeLessThanOrEqual(EXPORT_MAX_PIXELS * 1.001);
    expect(max.dpi).toBeGreaterThan(300);
    expect(max.dpi).toBeLessThan(600);
    expect(defaultResolution(opts)?.id).toBe("dpi300");
  });

  it("mały arkusz zaimportowany gęściej niż 300 DPI: domyślnie podkład, nie gorszy eksport; pusta lista — brak", () => {
    // A4 (595 × 842 pt) z rastrem 3300 px ≈ 400 DPI.
    const a4: PlanSource = { kind: "pdf", ref: "r", size: 1, page: 1, pages: 1, pageW: 595.28, pageH: 841.89 };
    const opts = exportResolutions({ w: 3300, h: 4667 }, 1, a4, true);
    expect(opts.find((o) => o.id === "dpi300")!.s).toBeLessThan(1);
    expect(defaultResolution(opts)?.id).toBe("base");
    expect(defaultResolution([])).toBeUndefined();
  });

  it("bez ostrego źródła tylko podkład; raster z kopią roboczą — także oryginał", () => {
    expect(exportResolutions(a3Image, 0.5, a3, false).map((o) => o.id)).toEqual(["base"]);
    expect(exportResolutions({ w: 5000, h: 4000 }, 0.5, null, true).map((o) => o.label)).toEqual(["Podkład", "Oryginał"]);
    // Oryginał 48 MP ponad limit — „Maks.”, nie obietnica pełnej rozdzielczości.
    expect(exportResolutions({ w: 8000, h: 6000 }, 0.5, null, true).map((o) => o.label)).toEqual(["Podkład", "Maks."]);
    // Podkład to już oryginał — „Oryginał” nic nie dodaje.
    expect(exportResolutions({ w: 3000, h: 2000 }, 1, null, true).map((o) => o.id)).toEqual(["base"]);
  });

  it("DXF: pełna i 2×; domyślnie najostrzejsza bez przycięcia", () => {
    const dxf: PlanSource = { kind: "dxf", ref: "r", size: 1, minX: 0, minY: 0, w: 3000, h: 2000, units: 4 };
    const opts = exportResolutions({ w: 3000, h: 2000 }, 0.8, dxf, true);
    expect(opts.map((o) => o.label)).toEqual(["Podkład", "Pełna", "2×"]);
    expect(defaultResolution(opts)?.id).toBe("x2");
  });

  it("każda opcja mieści się w limicie pikseli i boku; przycięte opcje się nie powtarzają (fast-check)", () => {
    fc.assert(fc.property(
      fc.integer({ min: 200, max: 14000 }), fc.integer({ min: 200, max: 14000 }), fc.double({ min: 0.1, max: 1, noNaN: true }),
      fc.double({ min: 100, max: 5000, noNaN: true }),
      (w, h, baseRes, pageW) => {
        const src: PlanSource = { kind: "pdf", ref: "r", size: 1, page: 1, pages: 1, pageW, pageH: pageW * (h / w) };
        const opts = exportResolutions({ w, h }, baseRes, src, true);
        for (const o of opts) {
          expect(o.w * o.h).toBeLessThanOrEqual(EXPORT_MAX_PIXELS * 1.01);
          expect(Math.max(o.w, o.h)).toBeLessThanOrEqual(EXPORT_MAX_SIDE + 1);
        }
        expect(opts.filter((o) => o.label === "Maks.").length).toBeLessThanOrEqual(1);
      },
    ));
  });
});
