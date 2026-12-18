import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisProject, PlanMark } from "./model";

const decode = vi.hoisted(() => vi.fn());
const addEntry = vi.hoisted(() => vi.fn((e: object) => ({ id: "e1", ...e })));
vi.mock("./planDecode", () => ({ decodePlanImage: decode }));
vi.mock("@/lib/study/journalActions", () => ({ addJournalEntry: addEntry }));

import { defectFromPin, pinCropRect } from "./pinJournal";

const project = { id: "p1", name: "Parter", image: { ref: "img", w: 4000, h: 3000 } } as unknown as AnalysisProject;
const pin = (x: number, y: number, text?: string) => ({ id: "m1", type: "pin", pts: [x, y], at: 0, ...(text ? { text } : {}) }) as PlanMark;

beforeEach(() => {
  decode.mockReset();
  addEntry.mockClear();
});

describe("wycinek planu wokół pinezki (Fala 0.4)", () => {
  it("pinezka w środku — na środku kadru 900 px", () => {
    expect(pinCropRect({ w: 4000, h: 3000 }, 2000, 1500)).toEqual({ sx: 1550, sy: 1050, span: 900 });
  });

  it("przy krawędzi kadr przesuwa się do środka obrazu; mały obraz — cały krótszy bok", () => {
    expect(pinCropRect({ w: 4000, h: 3000 }, 10, 2990)).toEqual({ sx: 0, sy: 2100, span: 900 });
    expect(pinCropRect({ w: 600, h: 400 }, 300, 200)).toEqual({ sx: 100, sy: 0, span: 400 });
  });

  it("kadr zawsze w obrazie i zawiera pinezkę z obrazu (fast-check)", () => {
    fc.assert(fc.property(
      fc.integer({ min: 1, max: 20_000 }), fc.integer({ min: 1, max: 20_000 }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }),
      (w, h, fx, fy) => {
        const x = fx * w, y = fy * h;
        const { sx, sy, span } = pinCropRect({ w, h }, x, y);
        expect(sx).toBeGreaterThanOrEqual(0);
        expect(sy).toBeGreaterThanOrEqual(0);
        expect(sx + span).toBeLessThanOrEqual(w + 1e-9);
        expect(sy + span).toBeLessThanOrEqual(h + 1e-9);
        expect(x).toBeGreaterThanOrEqual(sx - 1e-9);
        expect(x).toBeLessThanOrEqual(sx + span + 1e-9);
        expect(y).toBeGreaterThanOrEqual(sy - 1e-9);
        expect(y).toBeLessThanOrEqual(sy + span + 1e-9);
      },
    ));
  });
});

describe("„Dodaj usterkę” z pinezki (Fala 0.4)", () => {
  it("bez obrazu na urządzeniu wpis powstaje bez zdjęcia, z nazwą analizy, opisem pinezki i budową", async () => {
    decode.mockResolvedValue(null);
    const entry = await defectFromPin(project, pin(100, 100, "przeciek przy pionie"), "Kowalscy");
    expect(entry?.id).toBe("e1");
    expect(addEntry).toHaveBeenCalledWith({ kind: "problem", topic: null, text: "Usterka na planie „Parter”: przeciek przy pionie", images: [], site: "Kowalscy" });
  });

  it("bez budowy analizy nie podaje `site` (wpis idzie do bieżącej budowy Dziennika); błąd dekodowania nie blokuje wpisu", async () => {
    decode.mockRejectedValue(new Error("brak pamięci"));
    await defectFromPin(project, pin(5, 5));
    expect(addEntry).toHaveBeenCalledWith({ kind: "problem", topic: null, text: "Usterka na planie „Parter”", images: [] });
  });

  it("wycinek z kopii roboczej, gdy jest (mniejszy obraz do dekodowania)", async () => {
    decode.mockResolvedValue(null);
    const withWork = { ...project, work: { ref: "work", w: 2000, h: 1500 } } as AnalysisProject;
    await defectFromPin(withWork, pin(1, 1));
    expect(decode).toHaveBeenCalledWith(withWork.work);
  });
});
