import { beforeEach, describe, expect, it, vi } from "vitest";

// jsPDF jako atrapa zapisująca, co trafia na którą stronę (wzór: `pdfBuilders.test.ts`).
const rec = vi.hoisted(() => ({ texts: [] as { page: number; t: string; y: number }[], rules: [] as { page: number; y: number }[], pages: 1, images: 0, current: 1 }));

vi.mock("jspdf", () => ({
  default: class FakeJsPdf {
    addFont() {}
    setFont() {}
    setFontSize() {}
    setDrawColor() {}
    setLineWidth() {}
    line(_x: number, y: number) { rec.rules.push({ page: rec.current, y }); }
    getTextWidth() { return 10; }
    splitTextToSize(t: string) { return [t]; }
    text(t: string | string[], _x: number, y: number) { for (const x of [t].flat()) rec.texts.push({ page: rec.current, t: String(x), y }); }
    addPage() { rec.pages += 1; rec.current = rec.pages; }
    getNumberOfPages() { return rec.pages; }
    setPage(p: number) { rec.current = p; }
    getImageProperties() { return { width: 100, height: 50 }; }
    addImage() { rec.images += 1; }
    output() { return new Blob(["%PDF-fake"], { type: "application/pdf" }); }
  },
}));

import { buildMeasureProtocol, MEASURE_NOTICE, measurePrint, type CircuitTest, type SiteMeasure } from "./measure";
import { buildMeasurePdf, measurePdfName } from "./measurePdf";

beforeEach(() => { rec.texts = []; rec.rules = []; rec.pages = 1; rec.images = 0; rec.current = 1; });

const all = () => rec.texts.map((x) => x.t).join("\n");
const c = (i: number, over: Partial<CircuitTest> = {}): CircuitTest => ({ id: `c${i}`, order: i, name: `Obwód nr ${i}`, ...over });
const site = { name: "Lipowa 5", address: "ul. Lipowa 5", investor: "Ewa Nowak" };
const head = { date: "2026-12-24", person: "Jan Kowalski", license: "E/123/2026", meter: "Sonel MPI-530 nr 77" };

describe("buildMeasurePdf", () => {
  it("dane budowy, firma, wyniki z kreskami, osoba, uprawnienia, miernik i zdanie o ocenie", async () => {
    const m: SiteMeasure = { circuits: [c(1, { protection: "B16", pe: 0.35, iso: 500, isoOver: true, note: "puszka 5 Ω" }), c(2)], head };
    await buildMeasurePdf(buildMeasureProtocol(site, m), { company: "Elektro-Jan", footer: "Odcisk dokumentu: 3F2A" });
    for (const t of ["Elektro-Jan", "Protokół pomiarów instalacji elektrycznej", "Lipowa 5", "Adres: ul. Lipowa 5", "Inwestor: Ewa Nowak", "Data pomiarów: 24 grudnia 2026", "0,35", ">500", "—",
      "Imię i nazwisko: Jan Kowalski", "Numer uprawnień: E/123/2026", "Miernik: Sonel MPI-530 nr 77", MEASURE_NOTICE, "Odcisk dokumentu: 3F2A"]) expect(all()).toContain(t);
    // Czcionka dokumentów nie ma „Ω”: znak musi zniknąć także z tekstu wpisanego ręcznie.
    expect(all()).toContain("1. Obwód nr 1: puszka 5 om");
    expect(all()).not.toMatch(/[\u03A9\u2126]/);
    expect(all()).not.toMatch(/bezpieczn|w normie|spełnia/i);
  });

  it("układ sieci, napięcie próby, oględziny, typ RCD i zdjęcia miernika (E4)", async () => {
    const m: SiteMeasure = { circuits: [c(1, { rcdType: "AC", photo: "b".repeat(64) })], head: { ...head, grid: "TN-S", isoVolts: 500, visual: "bad", visualNote: "brak osłony" } };
    const p = buildMeasureProtocol(site, m);
    expect(p.photos).toEqual([{ ref: "b".repeat(64), caption: "1. Obwód nr 1" }]);
    await buildMeasurePdf(p, { company: "", photos: [{ dataUrl: "data:image/jpeg;base64,AAAA", caption: p.photos[0].caption }] });
    for (const t of ["Układ sieci: TN-S", "Napięcie próby izolacji: 500 V", "Wynik oględzin: negatywny — brak osłony", "Typ RCD", "AC", "Zdjęcia miernika", "1. Obwód nr 1"]) expect(all()).toContain(t);
    expect(rec.images).toBe(1);
  });

  it("100 obwodów: nagłówek tabeli na każdej stronie z wierszami, żaden wiersz nie ginie", async () => {
    await buildMeasurePdf(buildMeasureProtocol(site, { circuits: Array.from({ length: 100 }, (_, i) => c(i + 1)), head }), { company: "" });
    const rows = rec.texts.filter((x) => /^Obwód nr \d+$/.test(x.t));
    expect(rows).toHaveLength(100);
    const pages = [...new Set(rows.map((x) => x.page))];
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) expect(rec.texts.some((x) => x.page === p && x.t === "Biegunowość")).toBe(true);
  });

  it("kreski tabeli leżą między wierszami, nie na tekście", async () => {
    await buildMeasurePdf(buildMeasureProtocol(site, { circuits: Array.from({ length: 40 }, (_, i) => c(i + 1)), head }), { company: "" });
    expect(rec.rules.length).toBeGreaterThan(40);
    // Litery stoją na linii pisma `y` i sięgają ok. 2,6 mm w górę.
    const crossed = rec.rules.filter((r) => rec.texts.some((x) => x.page === r.page && r.y <= x.y && r.y > x.y - 2.6));
    expect(crossed).toEqual([]);
  });

  it("podpis: obraz, imię i data; po zmianie wyników dopisek, że treść jest inna", async () => {
    const base: SiteMeasure = { circuits: [c(1, { pe: 0.35 })], head };
    const signature = { image: "a".repeat(64), name: "Jan Kowalski", at: new Date(2026, 11, 24, 12).getTime(), print: measurePrint(base) };
    const signed: SiteMeasure = { ...base, head: { ...head, signature } };
    await buildMeasurePdf(buildMeasureProtocol(site, signed), { company: "", signatureDataUrl: "data:image/png;base64,AAAA" });
    expect(rec.images).toBe(1);
    expect(all()).toContain("Podpisał: Jan Kowalski, 24.12.2026");
    expect(all()).not.toContain("treść zmieniono po podpisie");
    rec.texts = [];
    await buildMeasurePdf(buildMeasureProtocol(site, { ...signed, circuits: [c(1, { pe: 0.9 })] }), { company: "" });
    expect(all()).toContain("(obraz podpisu niedostępny) — treść zmieniono po podpisie");
  });

  it("nazwa pliku z nazwą budowy", () => expect(measurePdfName("Lipowa 5")).toMatch(/^Protokol pomiarow.*Lipowa 5.*\.pdf$/));
});
