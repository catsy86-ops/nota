import { expect, it, vi } from "vitest";

const rec = vi.hoisted(() => ({ texts: [] as string[], images: 0 }));
vi.mock("jspdf", () => ({
  default: class {
    pages = 1;
    addFileToVFS() {} addFont() {} setFont() {} setFontSize() {} setDrawColor() {} setLineWidth() {} line() {} setPage() {}
    splitTextToSize(t: string) { return [t]; }
    text(t: string) { rec.texts.push(t); }
    addPage() { this.pages += 1; }
    getNumberOfPages() { return this.pages; }
    getImageProperties() { return { width: 4, height: 3 }; }
    addImage() { rec.images += 1; }
    output() { return new Blob(["%PDF"]); }
  },
}));

import { buildRoutesPdf, routesPdfName } from "./routesPdf";

it("pomieszczenie: zdjęcia z podpisem, oznaczenia, braki i zdjęcie bez pliku", async () => {
  await buildRoutesPdf({
    site: "Lipowa 5", date: "27.12.2026", left: 0,
    rooms: [{ name: "Salon", photos: [{ ref: "a", caption: "Ściana 1, 2.12.2026" }, { ref: "b", caption: "Ściana 2, 2.12.2026" }], noRoutes: "ściana 3", missing: "ściana 4", left: 2 }],
  }, { company: "", images: new Map([["a", "data:image/jpeg;base64,x"]]) });
  expect(rec.images).toBe(1);
  for (const t of ["Salon", "Ściana 1, 2.12.2026", "Bez przewodów: ściana 3", "Brak zdjęcia: ściana 4", "Zdjęcia poza tym dokumentem: 2", "Ściana 2, 2.12.2026: pliku zdjęcia nie ma w tym dokumencie"]) expect(rec.texts).toContain(t);
  expect(routesPdfName("Lipowa 5")).toBe("Trasy przed zakryciem - Lipowa 5.pdf");
});
