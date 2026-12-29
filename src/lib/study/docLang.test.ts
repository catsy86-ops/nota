import { describe, expect, it } from "vitest";
import { DOC_LANGS, docDate, docDayKey, docLangOf, docName, docPeriod, docSlope, docT, docTestLine } from "./docLang";
import { buildHandover, handoverText } from "./handover";
import { cleanSite } from "./sites";
import { TRADE_IDS, tradePack } from "./trades/registry";
import { slopeLabel } from "./slope";
import { testLine, type PressureTest } from "./pressureTest";
import { buildTestProtocol, TEST_SYSTEMS } from "./testProtocol";
import { PDF_FONT_RANGES } from "./pdfWriter";

const at = (d: number) => new Date(2026, 9, d, 12).getTime();
const FOREIGN = ["de", "en"] as const;
const card = { id: "s", name: "Musterweg 5", address: "Musterweg 5", investor: "Max Mustermann" };

describe("słownik dokumentów", () => {
  it("tłumaczy każdą fabryczną nazwę, która trafia na protokół, w każdej branży", () => {
    const left = new Set<string>();
    for (const id of TRADE_IDS) {
      const p = tradePack(id);
      const names = [
        ...p.stages.map((s) => s.name), ...(p.stageTemplates.odbior?.checklist ?? []), ...p.points.types.map((t) => t.label),
        ...p.points.rooms.map((r) => r.name), ...Object.values(p.points.stepLabel), ...Object.values(p.points.sideShort), ...p.photoCaptions,
        ...Object.values(p.documents.handoverTitle).flatMap((t) => [t.whole, t.partial]),
      ];
      for (const lang of FOREIGN) for (const n of names) docName(lang, n as string, left);
    }
    expect([...left]).toEqual([]);
  });

  it("tłumaczy każdą etykietę protokołu próby, dla każdej instalacji i wyniku", () => {
    const left = new Set<string>();
    for (const system of TEST_SYSTEMS) for (const medium of ["air", "water", "sewer"] as const) for (const ok of [true, false]) {
      const p = buildTestProtocol({ at: at(1), text: "", testSystem: system, test: { medium, bar: 6, minutes: 30, drop: 0, ok } }, { name: "X" });
      for (const lang of FOREIGN) for (const s of [p.title, p.medium, ...p.rows.map(([l]) => l), p.result ?? "", p.notice ?? ""]) docName(lang, s, left);
    }
    expect([...left]).toEqual([]);
  });

  it("ma tylko znaki, które drukuje czcionka PDF", () => {
    const { h } = { h: FOREIGN.flatMap((lang) => TRADE_IDS.flatMap((id) => tradePack(id).stages.map((s) => docName(lang, s.name)))) };
    const ok = (ch: string) => PDF_FONT_RANGES.some(([a, b]) => ch.codePointAt(0)! >= a && ch.codePointAt(0)! <= b);
    expect([...h.join("")].filter((c) => !ok(c))).toEqual([]);
  });
});

describe("docName", () => {
  it("nazwa z numerem się tłumaczy, własna zostaje i jest zgłoszona", () => {
    const left = new Set<string>();
    expect(docName("de", "Łazienka 2", left)).toBe("Bad 2");
    expect(docName("de", "Łazienka · Umywalka · 58 cm", left)).toBe("Bad · Waschtisch · 58 cm");
    expect(docName("en", "Salon u Marka", left)).toBe("Salon u Marka");
    expect(docName("de", "constructor", left)).toBe("constructor");
    expect([...left]).toEqual(["Salon u Marka", "constructor"]);
  });

  it("po polsku nic się nie zmienia i nic nie jest zgłaszane", () => {
    const left = new Set<string>();
    expect(docName("pl", "Salon u Marka", left)).toBe("Salon u Marka");
    expect(left.size).toBe(0);
    expect(docT("pl", "Adres")).toBe("Adres");
  });
});

describe("daty i liczby", () => {
  it("data i okres", () => {
    expect(DOC_LANGS.map((l) => docDate(l, at(4)))).toEqual(["04.10.2026", "04.10.2026", "4 Oct 2026"]);
    expect(docDayKey("en", "2026-10-30")).toBe("30 Oct 2026");
    expect(docPeriod("de", at(5), at(23))).toBe("5.–23. Oktober 2026");
    expect(docPeriod("en", at(5), at(23))).toBe("5–23 October 2026");
    expect(docPeriod("de", at(5), at(5))).toBe("5. Oktober 2026");
    expect(docPeriod("en", at(30), new Date(2026, 10, 2, 12).getTime())).toBe("30 October – 2 November 2026");
    expect(docPeriod("de", at(30), new Date(2027, 0, 2, 12).getTime())).toBe("30. Oktober 2026 – 2. Januar 2027");
  });

  it("spadek i linia próby; po polsku tak samo jak na ekranie", () => {
    const t: PressureTest = { medium: "water", bar: 6.5, minutes: 30, drop: 0.1, ok: false };
    expect(docTestLine("pl", t)).toBe(testLine(t));
    expect(docTestLine("pl", { ...t, noResult: true })).toBe(testLine({ ...t, noResult: true }));
    expect(docTestLine("pl", t, "gaz")).toBe(testLine(t, "gaz"));
    expect(docTestLine("de", t)).toBe("Dichtheitsprüfung (Wasser, 6,5 bar, 30 min, Druckabfall 0,1 bar): undicht");
    expect(docTestLine("en", t)).toBe("Leak test (water, 6.5 bar, 30 min, pressure drop 0.1 bar): leak found");
    expect(slopeLabel(-1.2)).toBe("2,1% (1,2°)");
    expect(docSlope("de", -1.2)).toBe("2,1 % (1,2°)");
    expect(docSlope("en", 1.2)).toBe("2.1% (1.2°)");
  });
});

describe("protokół w języku klienta", () => {
  const journal = [
    { id: "t", at: at(2), kind: "ok" as const, topic: null, text: "", site: "Musterweg 5", siteId: "s", checked: [], images: [], test: { medium: "water" as const, bar: 6, minutes: 30, drop: 0, ok: true } },
    { id: "p", at: at(3), kind: "problem" as const, topic: null, text: "Brak baterii", site: "Musterweg 5", siteId: "s", checked: [], images: [], owner: "Marek", due: "2026-10-30" },
  ];
  const stages = [{ id: "woda", name: "Rozprowadzenie wody", done: at(2) }, { id: "s-1", name: "Mój etap" }];

  it("tekst po niemiecku; własne nazwy i uwagi zostają i są na liście", () => {
    const h = buildHandover(journal, { ...card, stages }, at(5), undefined, undefined, "de");
    const text = handoverText(h);
    expect(text).toContain("# Abnahmeprotokoll Sanitärinstallation — Musterweg 5");
    expect(text).toContain("Auftraggeber: Max Mustermann");
    expect(text).toContain("Ausführungszeitraum: 2.–3. Oktober 2026");
    expect(text).toContain("- [x] Trinkwasserleitungen (02.10.2026)");
    expect(text).toContain("Brak baterii (verantwortlich: Marek, Frist: 30.10.2026)");
    expect(h.untranslated).toEqual(["Mój etap", "Brak baterii"]);
    // Poza zgłoszonymi tekstami nie zostaje nic z polskimi znakami.
    const rest = h.untranslated.reduce((s, x) => s.replace(x, ""), text);
    expect(rest).not.toMatch(/[ąćęłńśźż]/i);
  });

  it("po polsku lista jest pusta", () => {
    expect(buildHandover(journal, { ...card, stages }, at(5)).untranslated).toEqual([]);
  });
});

describe("język w karcie budowy", () => {
  it("nieznany kod zostaje w karcie, a dokument jest po polsku", () => {
    const base = { ...card, created: 1 };
    expect(cleanSite({ ...base, docLang: "de" })).toMatchObject({ docLang: "de" });
    expect(cleanSite({ ...base, docLang: "uk" })).toMatchObject({ docLang: "uk" });
    expect(cleanSite({ ...base, docLang: "pl" })).not.toHaveProperty("docLang");
    expect(cleanSite({ ...base, docLang: 7 })).not.toHaveProperty("docLang");
    expect(docLangOf({ docLang: "uk" })).toBe("pl");
    expect(docLangOf({ docLang: "en" })).toBe("en");
    expect(docLangOf(null)).toBe("pl");
  });
});
