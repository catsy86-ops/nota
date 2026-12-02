import { beforeEach, describe, expect, it, vi } from "vitest";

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

import type { PressureTest } from "./pressureTest";
import { buildTestProtocol, defaultSystem, GAS_NOTICE, testPressures } from "./testProtocol";
import { buildTestProtocolPdf } from "./testProtocolPdf";

beforeEach(() => { rec.texts = []; rec.pages = 1; rec.images = 0; });
const has = (s: string) => rec.texts.some((t) => t.includes(s));

const AT = new Date(2026, 11, 2, 10, 0).getTime();
const water: PressureTest = { medium: "water", bar: 9, minutes: 30, drop: 0.1, ok: true, readings: [{ at: 0, bar: 9 }, { at: 900, bar: 8.95 }, { at: 1800, bar: 8.9 }] };
const site = { name: "Lipowa 5", address: "ul. Lipowa 5", investor: "Anna Nowak" };

describe("protokół próby szczelności (P3.1, P3.2)", () => {
  it("ciśnienia: z odczytów minutnika, a bez nich z ciśnienia próbnego i spadku", () => {
    expect(testPressures(water)).toEqual({ start: 9, end: 8.9 });
    expect(testPressures({ medium: "air", bar: 6, minutes: 30, drop: 0.2, ok: false })).toEqual({ start: 6, end: 5.8 });
    expect(testPressures({ medium: "air", bar: null, minutes: null, drop: null, ok: true })).toEqual({ start: null, end: null });
  });

  it("woda: tytuł, wiersze, odczyty i wynik; instalacja domyślna z medium", () => {
    expect(defaultSystem({ medium: "sewer" })).toBe("kan");
    const p = buildTestProtocol({ at: AT, text: "Próba pionu", test: water }, site);
    expect(p.title).toBe("Protokół z próby szczelności instalacji wodociągowej");
    expect(p.rows).toEqual([["Ciśnienie początkowe", "9 bar"], ["Ciśnienie końcowe", "8,9 bar"], ["Czas próby", "30 min"], ["Spadek ciśnienia", "0,1 bar"]]);
    expect(p.result).toBe("instalacja szczelna");
    expect(p.readings).toContain("15 min 8,95 bar");
  });

  it("c.o. i kanalizacja: własny tytuł; kanalizacja tylko czas obserwacji", () => {
    expect(buildTestProtocol({ at: AT, text: "", test: water, testSystem: "co" }, site).title).toBe("Protokół z próby szczelności instalacji centralnego ogrzewania");
    const kan = buildTestProtocol({ at: AT, text: "", test: { medium: "sewer", bar: null, minutes: 60, drop: null, ok: false } }, site);
    expect(kan.title).toContain("kanalizacyjnej");
    expect(kan.rows).toEqual([["Czas obserwacji", "60 min"]]);
    expect(kan.result).toBe("instalacja nieszczelna");
  });

  it("gaz (PB-5): bez spadku, bez odczytów i bez wyniku — puste miejsce i uwaga", () => {
    const p = buildTestProtocol({ at: AT, text: "", test: water, testSystem: "gaz" }, site);
    expect(p.rows.map(([l]) => l)).toEqual(["Ciśnienie początkowe", "Ciśnienie końcowe", "Czas próby"]);
    expect(p.result).toBeNull();
    expect(p.readings).toBe("");
    expect(p.notice).toBe(GAS_NOTICE);
  });

  it("PDF: nagłówek, przebieg, wynik, zdjęcie manometru, podpis i stopka; gaz z pustym wynikiem", async () => {
    const p = buildTestProtocol({ at: AT, text: "Próba pionu", test: water, testSigner: "Anna Nowak", testSigned: AT, testSignature: "x".repeat(64) }, site);
    await buildTestProtocolPdf(p, { company: "Hydro", photo: { dataUrl: "data:image/png;base64,AA==", caption: "manometr" }, signatureDataUrl: "data:image/png;base64,AA==", footer: "Odcisk dokumentu: AB" });
    for (const s of ["Hydro", "Protokół z próby szczelności instalacji wodociągowej", "Inwestor: Anna Nowak", "Ciśnienie początkowe", "Wynik próby: instalacja szczelna", "Uwagi: Próba pionu", "Podpisał: Anna Nowak", "Odcisk dokumentu: AB"]) expect(has(s), s).toBe(true);
    expect(rec.images).toBe(2);
    rec.texts = [];
    await buildTestProtocolPdf(buildTestProtocol({ at: AT, text: "", test: water, testSystem: "gaz" }, site), { company: "" });
    expect(has("Wynik próby: ____")).toBe(true);
    expect(has("szczelna")).toBe(false);
    expect(has(GAS_NOTICE)).toBe(true);
  });
});
