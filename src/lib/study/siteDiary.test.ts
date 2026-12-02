import { beforeEach, describe, expect, it, vi } from "vitest";

// Atrapa jsPDF jak w `pdfBuilders.test.ts`: zapisuje tekst, strony i obrazy.
const rec = vi.hoisted(() => ({ texts: [] as string[], pages: 1, images: 0 }));

vi.mock("jspdf", () => ({
  default: class FakeJsPdf {
    addFont() {}
    setFont() {}
    setFontSize() {}
    getTextWidth() { return 10; }
    splitTextToSize(t: string) { return [t]; }
    text(t: string) { rec.texts.push(String(t)); }
    addPage() { rec.pages += 1; }
    getNumberOfPages() { return rec.pages; }
    setPage() {}
    getImageProperties() { return { width: 100, height: 75 }; }
    addImage() { rec.images += 1; }
    output() { return new Blob(["%PDF-fake"], { type: "application/pdf" }); }
  },
}));

import type { JournalEntry } from "./journalEntry";
import { buildSiteDiary, DIARY_NOTICE } from "./siteDiary";
import { buildSiteDiaryPdf } from "./siteDiaryPdf";

beforeEach(() => { rec.texts = []; rec.pages = 1; rec.images = 0; });

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const e = (id: string, over: Partial<JournalEntry>): JournalEntry =>
  ({ id, at: at(1, 8), kind: "ok", topic: null, text: "", site: "Lipowa 5", siteId: "lipowa-5", checked: [], images: [], ...over }) as JournalEntry;

const journal: JournalEntry[] = [
  e("c", { at: at(2, 9), text: "Przesunąć stelaż 20 cm", kind: "note", decidedBy: "Pani Nowak", by: "Grzegorz" }),
  e("a", { at: at(1, 8, 5), text: "Montaż pionu", by: "Grzegorz", images: ["img:1", "img:2"] }),
  e("b", { at: at(1, 14), text: "Przeciek pod zlewem", kind: "problem", resolved: at(1, 15), solution: "dokręcone", by: "Marek" }),
  e("d", { at: at(3, 10), text: "Dodatkowy zawór", kind: "note", extraWork: true, workAmount: 180, workAccepted: at(3, 11), workAcceptVia: "sign" }),
  e("x", { at: at(2, 9), text: "Inna budowa", site: "Polna", siteId: "polna" }),
];
const site = { id: "lipowa-5", name: "Lipowa 5", address: "ul. Lipowa 5", investor: "Anna Nowak" };

describe("dziennik budowy (P2.4)", () => {
  it("dni od najstarszego, tylko ta budowa; osoby, szczegóły problemu i wyróżnienia", () => {
    const d = buildSiteDiary(journal, site);
    expect(d.days.map((x) => x.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(d.period).toBe("1.12.2026 – 3.12.2026");
    expect(d.days[0].entries.map((x) => x.id)).toEqual(["a", "b"]);
    expect(d.days[0].people).toEqual(["Grzegorz", "Marek"]);
    expect(d.days[0].entries[1].details).toContain("Rozwiązane 1.12.2026: dokręcone");
    expect(d.days[1].entries[0]).toMatchObject({ kind: "Decyzja", mark: "DECYZJA INWESTORA (Pani Nowak)" });
    expect(d.days[2].entries[0].mark).toBe("ROBOTY DODATKOWE — 180 zł, podpisane 3.12.2026");
    expect(d).toMatchObject({ decisions: 1, extraWorks: 1, photos: 2 });
  });

  it("zakres dni włącznie; pusty zakres", () => {
    const d = buildSiteDiary(journal, site, { from: "2026-12-02", to: "2026-12-02" });
    expect(d.days.map((x) => x.day)).toEqual(["2026-12-02"]);
    expect(d.period).toBe("2.12.2026");
    expect(buildSiteDiary(journal, site, { from: "2027-01-01" }).days).toEqual([]);
  });

  it("PDF: nagłówek, zastrzeżenie o Prawie budowlanym, dni, wyróżnienia, miniatury i odcisk w stopce", async () => {
    const d = buildSiteDiary(journal, site);
    const photos = new Map([["img:1", { dataUrl: "data:image/png;base64,AA==", caption: "" }], ["img:2", { dataUrl: "data:image/png;base64,AA==", caption: "pion" }]]);
    const blob = await buildSiteDiaryPdf(d, { company: "Hydro Kowalski", photos, footer: "Odcisk dokumentu: ABCD-EF01" });
    expect(blob.type).toBe("application/pdf");
    const has = (s: string) => rec.texts.some((t) => t.includes(s));
    for (const s of ["Hydro Kowalski", "Dziennik budowy (wykonawcy)", "Inwestor: Anna Nowak", DIARY_NOTICE, "1.12.2026, wtorek", "Osoby: Grzegorz, Marek", "DECYZJA INWESTORA (Pani Nowak)", "Odcisk dokumentu: ABCD-EF01", "pion"]) {
      expect(has(s), s).toBe(true);
    }
    expect(has("Inna budowa")).toBe(false);
    expect(rec.images).toBe(2);
  });
});
