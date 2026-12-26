import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/types/note";

const m = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock("@/lib/backup/build", () => ({ embeddableImages: async () => [] }));
vi.mock("@/lib/pdfType", async (orig) => ({ ...(await orig<typeof import("@/lib/pdfType")>()), addPdfFonts: () => {} }));
vi.mock("jspdf", () => ({
  default: class {
    internal = { pageSize: { getWidth: () => 210 } };
    text(t: string | string[]) { m.texts.push(...[t].flat()); }
    splitTextToSize(t: string) { return t.split("\n"); }
    setFont() {} setFontSize() {} setTextColor() {} setDrawColor() {} line() {} addPage() {} save() {}
  },
}));

import { APP_NAME } from "./appName";
import { exportToPDF } from "./exportPdf";

beforeEach(() => { m.texts = []; });

describe("eksport notatek do PDF", () => {
  it("nagłówek ma nazwę aplikacji, a znaki spoza czcionki nie docierają do jsPDF (ucina na nich wiersz)", async () => {
    await exportToPDF([{ id: "a", title: "Próba → wynik", content: "✓ zrobione\nR ≤ 1 Ω, żółć", labels: ["a→b"], images: [], reminder: null } as unknown as Note]);
    expect(m.texts[0]).toBe(APP_NAME);
    expect(m.texts).toEqual(expect.arrayContaining(["Próba -> wynik", "[x] zrobione", "R <= 1 om, żółć", "Etykiety: a->b"]));
  });
});
