import { describe, expect, it } from "vitest";
import { MATERIAL_UNITS, priceWithUnit, tidyUnit, UNIT_MAX, WORK_UNITS } from "./units";
import { QUOTE_UNIT_MAX } from "./study/jobs";

describe("jednostki cennika i wyceny", () => {
  it("„m2” i „m^3” z klawiatury dostają indeks, reszta zostaje jak wpisana", () => {
    expect(["m2", "M2", "m 2", "m^2", " m² "].map(tidyUnit)).toEqual(["m²", "m²", "m²", "m²", "m²"]);
    expect(["m3", "m^3"].map(tidyUnit)).toEqual(["m³", "m³"]);
    expect(["m", "mb", "kpl.", "m23", ""].map(tidyUnit)).toEqual(["m", "mb", "kpl.", "m23", ""]);
  });

  it("limit jest ten sam co w pozycji wyceny, a podpowiedzi się w nim mieszczą", () => {
    expect(UNIT_MAX).toBe(QUOTE_UNIT_MAX);
    for (const u of [...WORK_UNITS, ...MATERIAL_UNITS]) expect(tidyUnit(u)).toBe(u);
  });

  it("cena z jednostką i bez", () => {
    expect(priceWithUnit(25, "m²")).toBe("25 zł/m²");
    expect(priceWithUnit(4.5, "m")).toBe("4,50 zł/m");
    expect(priceWithUnit(350)).toBe("350 zł");
  });
});
