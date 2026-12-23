import { describe, expect, it } from "vitest";
import { PLAN_NAME_MAX, sheetName } from "./model";

describe("nazwa analizy z jednej strony PDF (PL3)", () => {
  it("dopisuje numer strony, a długą nazwę skraca przed numerem", () => {
    expect(sheetName(" Parter ", 3)).toBe("Parter — str. 3");
    const long = sheetName("x".repeat(PLAN_NAME_MAX + 20), 12);
    expect(long).toHaveLength(PLAN_NAME_MAX);
    expect(long.endsWith("x — str. 12")).toBe(true);
  });
});
