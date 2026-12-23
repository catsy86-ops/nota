import { describe, expect, it } from "vitest";
import { barFill } from "./barFill";

describe("barFill", () => {
  it("przesuwa pełne wypełnienie o brakującą część", () => {
    expect(barFill(0).transform).toBe("translateX(-100%)");
    expect(barFill(40).transform).toBe("translateX(-60%)");
    expect(barFill(100).transform).toBe("translateX(0%)");
  });

  it("trzyma się zakresu 0–100, a dzielenie przez zero to pusty pasek", () => {
    expect(barFill(140).transform).toBe("translateX(0%)");
    expect(barFill(-5).transform).toBe("translateX(-100%)");
    expect(barFill(Number.NaN).transform).toBe("translateX(-100%)");
  });
});
