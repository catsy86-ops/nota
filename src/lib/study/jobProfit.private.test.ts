import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Atrapa jsPDF (jak w `jobPdf.test.ts`): zapisuje teksty dokumentu.
const rec = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock("jspdf", () => ({
  default: class FakeJsPdf {
    addFont() {}
    setFont() {}
    setFontSize() {}
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    getTextWidth() { return 10; }
    splitTextToSize(t: string) { return [t]; }
    text(t: string) { rec.texts.push(String(t)); }
    addPage() {}
    getNumberOfPages() { return 1; }
    setPage() {}
    getImageProperties() { return { width: 100, height: 100 }; }
    addImage() {}
    output() { return new Blob(["%PDF-fake"], { type: "application/pdf" }); }
  },
}));

import { buildJobDonePdf, buildJobPdf } from "./jobPdf";
import { quotePrint, type Job } from "./jobs";

/** Zysk, koszty i marża zostają na ekranie wykonawcy: nie widzi ich klient, szef ani pomocnik. */

const SRC = join(process.cwd(), "src");
const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .map((f) => f.replace(/\\/g, "/"))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  .map((f) => [f, readFileSync(join(SRC, f), "utf8")] as const);
const using = (pattern: RegExp) => sources.filter(([, text]) => pattern.test(text)).map(([f]) => f).sort();

beforeEach(() => { rec.texts = []; });

describe("zysk nie wychodzi poza ekran zlecenia", () => {
  it("wynik liczy tylko wiersz „Zysk”, a wiersz jest tylko w panelu zlecenia własnego", () => {
    expect(using(/["'][^"']*\/jobProfit["']/)).toEqual(["components/study/JobProfitRow.tsx"]);
    expect(using(/["'][^"']*\/JobProfitRow["']/)).toEqual(["components/study/SiteJobPanel.tsx"]);
  });

  it("panel zlecenia pokazuje się tylko, gdy budowa ma zlecenie", () => {
    const card = sources.find(([f]) => f === "components/study/SiteCardDialog.tsx")![1];
    expect(using(/["'][^"']*\/SiteJobPanel["']/)).toEqual(["components/study/SiteCardDialog.tsx"]);
    expect(card).toMatch(/\{job && \(\s*<TabsContent value="zlecenie"/);
  });

  it("inne koszty czyta tylko zysk, zapis i pole na ekranie", () => {
    expect(using(/otherCosts/i)).toEqual([
      "components/study/JobProfitRow.tsx", "components/study/SiteJobPanel.tsx",
      "lib/study/jobProfit.ts", "lib/study/jobs.ts", "lib/study/jobsStore.ts", "lib/study/yJobs.ts",
    ]);
  });

  it("PDF wyceny i potwierdzenia nie ma kosztów, ceny zakupu, marży ani zysku", async () => {
    const job: Job = {
      status: "done", statusAt: 1, created: 1, margin: 37, otherCosts: 777.77,
      items: [{ id: "a", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 1000, order: 0 }, { id: "b", kind: "material", name: "Bateria", qty: 1, unit: "szt.", price: 431, order: 1 }],
    };
    const card = { name: "Lipowa 5", address: "", investor: "Jan" };
    await buildJobPdf(job, card, { company: "Test", today: "2026-11-13" });
    await buildJobDonePdf(job, card, { company: "Test", today: "2026-11-13" });
    const all = rec.texts.join("\n");
    expect(all).toContain("590,47");
    expect(all).not.toMatch(/777|431|37\s?%|159,47|zysk|marż|koszt/i);
  });

  it("wpisanie innych kosztów nie zmienia treści podpisanej przez klienta", () => {
    const base: Job = { status: "quote", statusAt: 1, created: 1, items: [] };
    const withCosts: Job = { ...base, otherCosts: 50 };
    expect(quotePrint(withCosts)).toBe(quotePrint(base));
  });
});
