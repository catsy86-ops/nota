import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseScale, scaleCalibration } from "./scale";
import { searchPlan } from "./search";
import { cleanCalibration, type DetectedText } from "./model";
import { metersPerPixel } from "./geometry";

describe("skala z tekstu rysunku", () => {
  it("podpisana skala wygrywa z przypadkowym „1:20” w opisie", () => {
    expect(parseScale("Rzut parteru Skala 1:50 spadek 1:20")).toBe(50);
    expect(parseScale("SKALA: 1 : 100")).toBe(100);
    expect(parseScale("M 1:25")).toBe(25);
    expect(parseScale("detal 1:5 detal 1:5 rzut 1:50")).toBe(5);
  });

  it("B12: przecinek, kropka i ukośnik po skali nie przeszkadzają", () => {
    expect(parseScale("Rzut 1:50, detal 1:20")).toBe(50);
    expect(parseScale("Skala 1:100. Detal 1:20")).toBe(100);
    expect(parseScale("Skala:1:50/A3")).toBe(50);
    expect(parseScale("1:50,5")).toBeNull();
  });

  it("nie myli godzin, ułamków i dłuższych liczb", () => {
    expect(parseScale("spotkanie 11:30")).toBeNull();
    expect(parseScale("21:50")).toBeNull();
    expect(parseScale("1:50,5")).toBeNull();
    expect(parseScale("1:0")).toBeNull();
    expect(parseScale("1:99999")).toBeNull();
    expect(parseScale("")).toBeNull();
  });

  it("dowolny tekst daje null albo mianownik 1–5000 (fuzz)", () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (s) => {
      const d = parseScale(s);
      expect(d === null || (Number.isInteger(d) && d >= 1 && d <= 5000)).toBe(true);
    }));
    fc.assert(fc.property(fc.integer({ min: 1, max: 5000 }), fc.string({ maxLength: 40 }).filter((s) => !/\d/.test(s)), (d, around) => {
      expect(parseScale(`${around} Skala 1:${d} ${around}`)).toBe(d);
    }));
  });

  it("kalibracja ze skali: szerokość strony A3 (1190,55 pt) w 1:50 to 21 m, poprawny kształt", () => {
    const cal = scaleCalibration(50, { w: 8192 }, 1190.55, 5)!;
    expect(cal.meters).toBeCloseTo(21.0, 1);
    expect(cleanCalibration(cal)).toEqual(cal);
    expect(metersPerPixel(cal)! * 8192).toBeCloseTo(cal.meters, 6);
    expect(scaleCalibration(5000, { w: 8192 }, 14_400)).toBeNull();
  });
});

describe("szukanie na planie", () => {
  const box: [number, number, number, number] = [1, 2, 3, 4];
  const ocr = (text: string): DetectedText => ({ id: `t-${text}`, raw: text, text, box, confidence: 90, verified: true, at: 0 });

  it("bez ogonków i spacji, Ø = fi = φ; PDF przed OCR", () => {
    const hits = searchPlan("ø 20", [{ str: "Ø20 ZW", box }, { str: "Łazienka", box }], [ocr("fi 20 CW")]);
    expect(hits.map((h) => [h.from, h.text])).toEqual([["pdf", "Ø20 ZW"], ["ocr", "fi 20 CW"]]);
    expect(searchPlan("lazienka", [{ str: "Łazienka", box }], [])).toHaveLength(1);
    expect(searchPlan("   ", [{ str: "x", box }], [])).toEqual([]);
  });

  it("najwyżej 50 trafień", () => {
    expect(searchPlan("a", Array.from({ length: 80 }, () => ({ str: "a", box })), [])).toHaveLength(50);
  });
});
