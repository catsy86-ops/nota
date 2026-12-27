import { beforeEach, describe, expect, it, vi } from "vitest";

const rec = vi.hoisted(() => ({ texts: [] as { page: number; t: string; x: number; y: number }[], rects: [] as { page: number; x: number; y: number; w: number; h: number }[], format: "", pages: 1, current: 1 }));
vi.mock("jspdf", () => ({
  default: class {
    constructor(o: { format: string }) { rec.format = o.format; }
    addFont() {} setFont() {} setFontSize() {} setDrawColor() {} setLineWidth() {} line() {}
    // Znak ma milimetr szerokości: łamanie po słowach jak w jsPDF, żeby sprawdzić długie nazwy.
    splitTextToSize(t: string, w: number) {
      const out = [""];
      for (const word of t.split(" ")) { const next = `${out.at(-1)} ${word}`.trim(); if (next.length > w && out.at(-1)) out.push(word); else out[out.length - 1] = next; }
      return out;
    }
    text(t: string, x: number, y: number) { rec.texts.push({ page: rec.current, t, x, y }); }
    rect(x: number, y: number, w: number, h: number) { rec.rects.push({ page: rec.current, x, y, w, h }); }
    addPage() { rec.pages += 1; rec.current = rec.pages; }
    getNumberOfPages() { return rec.pages; }
    setPage(p: number) { rec.current = p; }
    output() { return new Blob(["%PDF"], { type: "application/pdf" }); }
  },
}));

import { buildBoardSheet } from "./board";
import { boardPdfName, buildBoardPdf, MODULE_MM } from "./boardPdf";
import type { CircuitTest } from "./measure";

const circuits = (n: number, over: Partial<CircuitTest> = {}): CircuitTest[] => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, order: i, name: `Gniazda ${i + 1}`, ...over }));
const sheet = (list: CircuitTest[]) => buildBoardSheet({ name: "Lipowa 5", address: "ul. Lipowa 5" }, list, "27.12.2026");
const all = () => rec.texts.map((x) => x.t);
beforeEach(() => { rec.texts = []; rec.rects = []; rec.pages = 1; rec.current = 1; });

describe("buildBoardPdf", () => {
  it.each([["a5", 210], ["a4", 297]] as const)("lista %s: wszystkie obwody, nagłówek na każdej stronie, nic poza kartką", async (format, height) => {
    await buildBoardPdf(sheet(circuits(100, { protection: "B16", cable: "YDYp 3×2,5" })), format);
    expect(rec.format).toBe(format);
    expect(all().filter((t) => /^Gniazda \d+$/.test(t))).toHaveLength(100);
    expect(rec.pages).toBeGreaterThan(1);
    expect(all().filter((t) => t === "Zabezp.")).toHaveLength(rec.pages);
    expect(Math.max(...rec.texts.map((x) => x.y))).toBeLessThan(height);
    expect(all()).toContain(`Stan na 27.12.2026, strona 1 z ${rec.pages}`);
  });

  it("etykiety: szerokość z liczby modułów, nic nie wychodzi za margines, długa nazwa ucięta z „…”", async () => {
    const list = circuits(60, { protection: "B16 3P", rcdGroup: "RCD 1" });
    list[1] = { ...list[1], protection: "B16", name: "Oświetlenie korytarza klatki schodowej piwnicy garażu oraz pomieszczenia gospodarczego" };
    await buildBoardPdf(sheet(list), "labels");
    expect(rec.rects).toHaveLength(61);
    expect(rec.rects[0].w).toBe(4 * MODULE_MM); // RCD nad obwodami 3-faz
    expect(rec.rects[1].w).toBe(3 * MODULE_MM);
    expect(Math.max(...rec.rects.map((r) => r.x + r.w))).toBeLessThanOrEqual(195.01);
    expect(Math.max(...rec.rects.map((r) => r.y + r.h))).toBeLessThanOrEqual(282);
    expect(rec.pages).toBeGreaterThan(1);
    expect(all().some((t) => t.endsWith("…"))).toBe(true);
  });

  it("nazwy plików", () => {
    expect(boardPdfName("Lipowa 5", "a5")).toBe("Opis rozdzielnicy - Lipowa 5.pdf");
    expect(boardPdfName("Lipowa 5", "labels")).toBe("Etykiety rozdzielnicy - Lipowa 5.pdf");
  });
});
