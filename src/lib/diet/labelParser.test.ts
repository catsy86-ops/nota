import { describe, expect, it } from "vitest";
import { parseNutritionLabel } from "./labelParser";

describe("parseNutritionLabel", () => {
  it("czyta kcal i białko z typowej polskiej etykiety", () => {
    expect(parseNutritionLabel(["Wartość odżywcza w 100 g", "Wartość energetyczna 1046 kJ / 250 kcal", "Tłuszcz 10 g", "Białko 12,5 g"]))
      .toEqual({ kcal: 250, protein: 12.5 });
  });
  it("jednostka przed liczbą: „kJ 1046 kcal 250” daje 250, nie 1046 (przegląd 2026-11-30)", () => {
    expect(parseNutritionLabel(["Wartość energetyczna kJ 1046 kcal 250", "Białko 12 g"])).toEqual({ kcal: 250, protein: 12 });
    expect(parseNutritionLabel(["Energia kJ 1046 / kcal 250"])).toEqual({ kcal: 250 });
  });
  it("przelicza kJ na kcal, gdy kcal brak", () => {
    expect(parseNutritionLabel(["Energia 1046 kJ", "Białko 8 g"])).toEqual({ kcal: 250, protein: 8 });
  });
  it("bierze pierwszą kolumnę (na 100 g), nie porcję", () => {
    expect(parseNutritionLabel(["Energia 250 kcal 125 kcal", "Białko 12 g 6 g"])).toEqual({ kcal: 250, protein: 12 });
  });
  it("poprawia typowe pomyłki OCR w liczbach", () => {
    expect(parseNutritionLabel(["Energia 2O0 kcal", "Protein 1O,5 g"])).toEqual({ kcal: 200, protein: 10.5 });
  });
  it("odrzuca wartości spoza zakresu i śmieci", () => {
    expect(parseNutritionLabel(["Energia 99999 kcal", "Białko 5000 g"])).toEqual({});
    expect(parseNutritionLabel(["lorem ipsum"])).toEqual({});
    expect(parseNutritionLabel([])).toEqual({});
  });
});
