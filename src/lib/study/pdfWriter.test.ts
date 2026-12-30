import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dataUrlToBytes } from "@/lib/imageStore";
import { cleanJpeg, jpegWithGps } from "@/test/fixtures/photoMeta";

// Atrapa jsPDF: zapisuje napisy z położeniem oraz teksty, które poszły do łamania i pomiaru.
const rec = vi.hoisted(() => ({ texts: [] as { t: string; y: number }[], measured: [] as string[], images: [] as number[][] }));
vi.mock("jspdf", () => ({
  default: class FakeJsPdf {
    addFont() {}
    setFont() {}
    setFontSize() {}
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    getTextWidth(t: string) { rec.measured.push(t); return 10; }
    splitTextToSize(t: string) { rec.measured.push(t); return [t]; }
    text(t: string, _x: number, y: number) { rec.texts.push({ t, y }); }
    addPage() {}
    getNumberOfPages() { return 1; }
    setPage() {}
    getImageProperties() { return { width: 100, height: 50 }; }
    addImage(_url: string, ...box: number[]) { rec.images.push(box); }
    output() { return new Blob(["%PDF-fake"], { type: "application/pdf" }); }
  },
}));

import { setCompanyLogo } from "./companyLogo";
import { blobToDataUrl, PDF_FONT_RANGES, pdfText, PdfWriter } from "./pdfWriter";

beforeEach(() => { rec.texts = []; rec.measured = []; rec.images = []; setCompanyLogo(""); });

describe("blobToDataUrl — zdjęcia do PDF", () => {
  it("D8: jsPDF osadza JPEG bajt w bajt, więc zdjęcie idzie do niego bez GPS", async () => {
    const url = await blobToDataUrl(new Blob([jpegWithGps()], { type: "image/jpeg" }));
    expect(url.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(dataUrlToBytes(url).bytes).toEqual(cleanJpeg());
  });
});

/** Znaki z tablicy `cmap` (format 4) pliku czcionki, bez sterujących. */
function fontCodes(name: string): number[] {
  const b = readFileSync(resolve(process.cwd(), "public/fonts", name));
  let cmap = 0;
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const o = 12 + i * 16;
    if (b.toString("latin1", o, o + 4) === "cmap") cmap = b.readUInt32BE(o + 8);
  }
  const codes = new Set<number>();
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const off = cmap + b.readUInt32BE(cmap + 8 + i * 8);
    if (b.readUInt16BE(off) !== 4) continue;
    const seg = b.readUInt16BE(off + 6) / 2;
    for (let s = 0; s < seg; s++) {
      const end = b.readUInt16BE(off + 14 + s * 2), start = b.readUInt16BE(off + 16 + seg * 2 + s * 2);
      for (let c = start; c <= end && c < 0xffff; c++) if (c >= 0x20) codes.add(c);
    }
  }
  return [...codes].sort((x, y) => x - y);
}

describe("pdfText — znaki spoza czcionki dokumentów", () => {
  const listed = PDF_FONT_RANGES.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));

  it.each(["protokol-regular.ttf", "protokol-bold.ttf"])("lista znaków zgadza się z plikiem %s", (name) => {
    expect(listed).toEqual(fontCodes(name));
  });

  it("znaki, które czcionka ma, zostają bez zmian", () => {
    const s = "Zażółć gęślą JAŹŃ 0,5 m² × 3 ± 2° − 50 zł · „a” — b… • Ø16 ½ µ €\nnowa linia";
    expect(pdfText(s)).toBe(s);
  });

  it.each([
    ["0 min 6 bar → 30 min 5,9 bar", "0 min 6 bar -> 30 min 5,9 bar"],
    ["✓ zalane, ✗ szczelne", "[x] zalane, [nie] szczelne"],
    ["spadek ≤ 0,1 i ≥ 0,05", "spadek <= 0,1 i >= 0,05"],
    ["5 Ω, 5Ω, 5 \u2126", "5 om, 5 om, 5 om"],
    ["10 kΩ, 500MΩ, 2 mΩ, 3 Ω/km, 4 Ωm", "10 kiloom, 500 megaom, 2 miliom, 3 om/km, 4 om·m"],
    ["IΔn 30 mA, 5 μA", "Idn 30 mA, 5 µA"],
    ["rura 2⅜, 10⁻³, CO₂", "rura 2 3⁄8, 10^−3, CO2"],
    ["⌀50, 5‰, ≈3", "Ø50, 5/1000, ~3"],
    ["1\u202f200\u202fzł", "1\u00a0200\u00a0zł"],
    ["s\u0301ciana", "ściana"],
    ["Łazienka 👍🏽 dół", "Łazienka  dół"],
    ["a\tb", "a b"],
    ["Іван 5 m", "???? 5 m"],
  ])("%s", (from, to) => {
    expect(pdfText(from)).toBe(to);
    // Napis przechodzi przez zamianę dwa razy: przed łamaniem i przy rysowaniu.
    expect(pdfText(to)).toBe(to);
  });
});

describe("PdfWriter — nagłówek i napisy", () => {
  it("tytuł stoi niżej niż nazwa firmy o więcej, niż ma wysokości; bez firmy jest sam tytuł", async () => {
    const w = await PdfWriter.create();
    w.header("  Hydro-Serwis ", "Wycena");
    expect(rec.texts.map((x) => x.t)).toEqual(["Hydro-Serwis", "Wycena"]);
    // Pismo 16 pkt z kreską nad wielką literą („Ó”) ma ok. 5 mm.
    expect(rec.texts[1].y - rec.texts[0].y).toBeGreaterThan(6);
    rec.texts = [];
    (await PdfWriter.create()).header("Hydro\nNIP: 5260250274", "Wycena");
    expect(rec.texts.map((x) => x.t)).toEqual(["Hydro", "NIP: 5260250274", "Wycena"]);
    rec.texts = [];
    (await PdfWriter.create()).header("   ", "Wycena");
    expect(rec.texts.map((x) => x.t)).toEqual(["Wycena"]);
  });

  it("każdy rodzaj napisu ma zamienione znaki, także ten do łamania i pomiaru", async () => {
    const w = await PdfWriter.create();
    const photo = { dataUrl: "data:image/png;base64,AAAA", caption: "podpis → Ω" };
    w.header("Firma →", "Tytuł ≤");
    w.heading("Sekcja ✓");
    w.line("wiersz Ω");
    w.table([{ header: "Kolumna Ω", width: 1 }, { header: "b", width: 1, align: "right" }], [["komórka →", "≤ 5"]]);
    w.keyValue("etykieta ≥", "5 Ω");
    w.photos([photo]);
    w.thumbnails([photo]);
    w.signatures(["Wykonawca →", "Klient ✓"], { dataUrl: photo.dataUrl, caption: "Jan → Nowak" });
    w.finish("stopka → ✓");
    const all = [...rec.texts.map((x) => x.t), ...rec.measured];
    expect(all.filter((t) => /[→✓≤≥Ω]/.test(t))).toEqual([]);
    for (const t of ["Firma ->", "Tytuł <=", "Sekcja [x]", "wiersz om", "Kolumna om", "komórka ->", "<= 5", "etykieta >=", "5 om", "stopka -> [x]"]) expect(rec.texts.map((x) => x.t)).toContain(t);
    expect(rec.texts.filter((x) => x.t === "podpis -> om")).toHaveLength(2);
  });
});

describe("logo firmy w nagłówku", () => {
  it("stoi nad nazwą, mieści się w ramce i nie nachodzi na tekst", async () => {
    setCompanyLogo("data:image/jpeg;base64,/9j/4AAQSkZJRg==");
    const w = await PdfWriter.create();
    w.header("Hydro Jan", "Wycena");
    const [, top, width, height] = rec.images[0];
    expect(width).toBeLessThanOrEqual(50);
    expect(height).toBeCloseTo(16);
    expect(width / height).toBeCloseTo(2);
    expect(rec.texts[0].t).toBe("Hydro Jan");
    expect(rec.texts[0].y).toBeGreaterThan(top + height + 3);
  });

  it("bez logo nagłówek stoi tam, gdzie dotąd", async () => {
    const w = await PdfWriter.create();
    const start = w.y;
    w.header("Hydro Jan", "Wycena");
    expect(rec.images).toEqual([]);
    expect(rec.texts[0].y).toBe(start);
  });
});
