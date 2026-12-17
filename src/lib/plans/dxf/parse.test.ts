import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeDxf, dxfSymbols, DXF_LIMITS, parseDxf, stripMtext } from "./parse";
import { aciColor, inkOnPaper } from "./aci";

const dxf = (parts: { header?: string; tables?: string; blocks?: string; entities: string }) => [
  "0", "SECTION", "2", "HEADER", parts.header ?? "9\n$INSUNITS\n70\n4", "0", "ENDSEC",
  "0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", parts.tables ?? "", "0", "ENDTAB", "0", "ENDSEC",
  "0", "SECTION", "2", "BLOCKS", parts.blocks ?? "", "0", "ENDSEC",
  "0", "SECTION", "2", "ENTITIES", parts.entities, "0", "ENDSEC", "0", "EOF",
].filter((s) => s !== "").join("\n");

const line = (x1: number, y1: number, x2: number, y2: number, layer = "0") => `0\nLINE\n8\n${layer}\n10\n${x1}\n20\n${y1}\n11\n${x2}\n21\n${y2}`;
const layer = (name: string, color: number) => `0\nLAYER\n2\n${name}\n70\n0\n62\n${color}`;

describe("DXF: parser", () => {
  it("linie na warstwach z kolorem, zasięg, jednostki i wyłączona warstwa", () => {
    const r = parseDxf(dxf({
      tables: [layer("ZW", 5), layer("UKRYTA", -1)].join("\n"),
      entities: [line(100, 200, 1100, 200, "ZW"), line(0, 0, 10, 10, "UKRYTA")].join("\n"),
    }));
    expect(r.insunits).toBe(4);
    expect(r.layers.map((l) => [l.name, l.off, l.count])).toEqual([["ZW", false, 1], ["UKRYTA", true, 1]]);
    expect(r.layers[0].color).toBe(0x0000ff);
    expect([r.minX, r.minY, r.maxX, r.maxY]).toEqual([0, 0, 1100, 200]);
    expect([...r.segs[0]]).toEqual([100, 200, 1100, 200]);
  });

  it("łuk, okrąg, polilinia z bulge (półokrąg), tekst i MTEXT", () => {
    const r = parseDxf(dxf({
      entities: [
        "0\nARC\n8\nA\n10\n0\n20\n0\n40\n10\n50\n0\n51\n90",
        "0\nLWPOLYLINE\n8\nP\n90\n2\n70\n0\n10\n0\n20\n0\n42\n1\n10\n20\n20\n0",
        "0\nTEXT\n8\nT\n10\n5\n20\n5\n40\n2.5\n1\nØ25 ZW",
        "0\nMTEXT\n8\nT\n10\n7\n20\n7\n40\n2\n1\n{\\fArial|b0;Pion\\PP1}",
      ].join("\n"),
    }));
    const arc = r.segs[0];
    // Pierwszy punkt łuku (10, 0), ostatni (0, 10); wszystkie na okręgu r = 10 (przesunięte o min).
    const ox = r.minX, oy = r.minY;
    for (let i = 0; i < arc.length; i += 2) expect(Math.hypot(arc[i] + ox, arc[i + 1] + oy)).toBeCloseTo(10, 3);
    const half = r.segs[1];
    // Półokrąg z (0,0) do (20,0): środek (10,0), promień 10.
    for (let i = 0; i < half.length; i += 2) expect(Math.hypot(half[i] + ox - 10, half[i + 1] + oy)).toBeCloseTo(10, 3);
    expect(r.texts.map((t) => t.str)).toEqual(["Ø25 ZW", "Pion P1"]);
  });

  it("blok: wstawienie ze skalą i obrotem, MINSERT, licznik; blok wstawiający sam siebie nie wywraca", () => {
    const blocks = [
      "0\nBLOCK\n8\n0\n2\nZAWOR\n70\n0\n10\n0\n20\n0", line(0, 0, 1, 0), "0\nENDBLK",
      "0\nBLOCK\n8\n0\n2\nPETLA\n70\n0\n10\n0\n20\n0", "0\nINSERT\n8\n0\n2\nPETLA\n10\n1\n20\n1", "0\nENDBLK",
    ].join("\n");
    const r = parseDxf(dxf({
      blocks,
      entities: [
        "0\nINSERT\n8\nARM\n2\nZAWOR\n10\n100\n20\n100\n41\n10\n42\n10\n50\n90",
        "0\nINSERT\n8\nARM\n2\nZAWOR\n10\n0\n20\n0\n70\n3\n71\n2\n44\n5\n45\n5",
        "0\nINSERT\n8\nX\n2\nPETLA\n10\n0\n20\n0",
      ].join("\n"),
    }));
    expect(r.inserts.filter((i) => i.name === "ZAWOR")).toHaveLength(7);
    const arm = r.layers.findIndex((l) => l.name === "ARM");
    expect(r.layers[arm].count).toBe(7);
    // Obrót 90° i skala 10: odcinek (0,0)–(1,0) staje się (100,100)–(100,110).
    const s = r.segs[arm];
    expect([s[0] + r.minX, s[1] + r.minY, s[2] + r.minX, s[3] + r.minY].map((v) => Math.round(v * 1000) / 1000)).toEqual([100, 100, 100, 110]);
    expect(r.warnings.join(" ")).toMatch(/sam siebie/);
  });

  it("losowe pary kodów nie wywracają parsera (fuzz)", () => {
    const pair = fc.tuple(fc.integer({ min: -5, max: 1100 }), fc.string({ maxLength: 12 }));
    fc.assert(fc.property(fc.array(pair, { maxLength: 300 }), fc.boolean(), (ps, wrap) => {
      const body = ps.map(([c, v]) => `${c}\n${v.replace(/\r?\n/g, " ")}`).join("\n");
      const r = parseDxf(wrap ? dxf({ entities: body }) : body);
      expect(r.segs.length).toBe(r.layers.length);
      for (const s of r.segs) expect(s.every(Number.isFinite)).toBe(true);
    }), { numRuns: 300 });
  });

  it("wygenerowane linie wracają z parsera w granicy ε (fuzz)", () => {
    const coord = fc.integer({ min: -100_000, max: 100_000 }).map((v) => v / 10);
    fc.assert(fc.property(fc.array(fc.tuple(coord, coord, coord, coord), { minLength: 1, maxLength: 50 }), (ls) => {
      const r = parseDxf(dxf({ entities: ls.map(([a, b, c, d]) => line(a, b, c, d)).join("\n") }));
      const s = r.segs[0];
      ls.forEach(([a, b, c, d], i) => {
        const eps = 0.02;
        expect(Math.abs(s[i * 4] + r.minX - a)).toBeLessThan(eps);
        expect(Math.abs(s[i * 4 + 1] + r.minY - b)).toBeLessThan(eps);
        expect(Math.abs(s[i * 4 + 2] + r.minX - c)).toBeLessThan(eps);
        expect(Math.abs(s[i * 4 + 3] + r.minY - d)).toBeLessThan(eps);
      });
    }), { numRuns: 100 });
  });

  it("limit elementów: nadmiar pominięty z ostrzeżeniem", () => {
    const n = DXF_LIMITS.entities + 5;
    const body = Array.from({ length: n }, () => "0\nPOINT\n8\n0\n10\n0\n20\n0").join("\n");
    expect(parseDxf(dxf({ entities: body })).warnings.join(" ")).toMatch(/Za dużo elementów/);
  });
});

describe("DXF: kodowanie i tekst", () => {
  it("ANSI_1250 (polskie znaki), AC1021+ jako UTF-8, sekwencje \\U+", () => {
    const head = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$DWGCODEPAGE\n3\nANSI_1250\n0\nENDSEC\n";
    const body = new Uint8Array([...new TextEncoder().encode(head + "1\n"), 0xa3, 0xb9, 0x9c, ...new TextEncoder().encode("\n")]);
    expect(decodeDxf(body)).toContain("Łąś");
    const utf = new TextEncoder().encode("0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1032\n0\nENDSEC\n1\nŻuraw \\U+00D8\n");
    expect(decodeDxf(utf)).toContain("Żuraw Ø");
  });

  it("kody znaków %%c, %%d, %%p", () => {
    expect(dxfSymbols("%%c25 ZW, 90%%d, %%p5 mm, 100%%%")).toBe("Ø25 ZW, 90°, ±5 mm, 100%");
  });

  it("MTEXT bez formatowania", () => {
    expect(stripMtext("{\\fArial|b1;\\H2.5x;Pion\\PWC}")).toBe("Pion WC");
    expect(stripMtext("\\S1#2;\" rura")).toBe("1/2\" rura");
    expect(stripMtext("a\\\\b\\{c\\}")).toBe("a\\b{c}");
  });

  it("paleta ACI: kolory podstawowe, biały na papierze robi się ciemny", () => {
    expect(aciColor(1)).toBe(0xff0000);
    expect(aciColor(-5)).toBe(0x0000ff);
    expect(inkOnPaper(aciColor(7))).toBe(0x202020);
    for (let i = 1; i < 256; i++) expect(aciColor(i)).toBeGreaterThanOrEqual(0);
  });
});
