import { describe, expect, it } from "vitest";
import { nextPanelSize, panelSizeAfterDrag } from "./usePanelHandle";

describe("uchwyt panelu edytora planów", () => {
  it("przeciągnięcie w górę powiększa, w dół zmniejsza — stopień na 40 px, bez wyjścia poza skalę", () => {
    expect(panelSizeAfterDrag("m", -40)).toBe("l");
    expect(panelSizeAfterDrag("m", -39)).toBe("m");
    expect(panelSizeAfterDrag("m", 45)).toBe("s");
    expect(panelSizeAfterDrag("s", -200)).toBe("l");
    expect(panelSizeAfterDrag("l", 500)).toBe("s");
  });

  it("stuknięcie przełącza po kolei i wraca do małego", () => {
    expect(nextPanelSize("s")).toBe("m");
    expect(nextPanelSize("m")).toBe("l");
    expect(nextPanelSize("l")).toBe("s");
  });
});
