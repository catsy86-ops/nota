import { beforeEach, describe, expect, it } from "vitest";
import { measureSpan, percentile, perfReportLines, recordInput, recordInteraction, recordShift, resetPerfForTests, startPerfProbe } from "./perf";

beforeEach(resetPerfForTests);

describe("pomiar wydajności", () => {
  it("percentyl: najbliższa pozycja", () => {
    expect(percentile([], 75)).toBeNull();
    expect(percentile([10], 75)).toBe(10);
    expect(percentile([40, 10, 30, 20], 75)).toBe(30);
    expect(percentile([40, 10, 30, 20], 100)).toBe(40);
  });

  it("odcinek trafia do raportu po klatce", async () => {
    const end = measureSpan("karta-budowy");
    end();
    await new Promise((r) => setTimeout(r, 60));
    expect(perfReportLines().join("\n")).toMatch(/karta-budowy \(1\): mediana \d+ ms/);
  });

  it("bez próbek raport mówi „brak”, a start sondy nie rzuca", () => {
    expect(() => startPerfProbe()).not.toThrow();
    expect(perfReportLines()[0]).toContain("brak");
  });

  it("jedno stuknięcie to jedna próba: liczy się najdłuższy wpis", () => {
    recordInteraction(7, 100, 24);
    recordInteraction(7, 160, 120);
    recordInteraction(7, 161, 16);
    expect(perfReportLines()[0]).toBe("reakcja na stuknięcie (1 prób): p75 120 ms, najgorsza 120 ms");
  });

  it("reakcja liczy się widokowi, w którym zaczęło się stuknięcie, nie temu, który się otworzył", () => {
    recordInput(100, "today");
    recordInput(900, "study");
    recordInteraction(1, 100, 250);
    recordInteraction(2, 900, 40);
    const text = perfReportLines().join("\n");
    expect(text).toContain("widok today (1): p75 250 ms");
    expect(text).toContain("widok study (1): p75 40 ms");
  });

  it("CLS to najgorsze okno: sekunda przerwy albo 5 s zaczyna nowe", () => {
    recordShift(0, 0.05);
    recordShift(500, 0.05);
    recordShift(3000, 0.02);
    expect(perfReportLines()).toContain("przesunięcia układu (CLS): 0.100");
    // Ciągłe drobne przesunięcia: po 5 s liczy się już nowe okno.
    resetPerfForTests();
    for (let t = 0; t < 10_000; t += 500) recordShift(t, 0.01);
    expect(perfReportLines()).toContain("przesunięcia układu (CLS): 0.100");
  });

  it("raport nie zdradza nazw folderów ani etykiet z adresu", () => {
    window.history.replaceState(null, "", "/folder/Tajne%20plany");
    recordInteraction(1, 5, 30);
    const text = perfReportLines().join("\n");
    expect(text).toContain("widok folder (1)");
    expect(text).not.toMatch(/Tajne/);
    window.history.replaceState(null, "", "/");
  });
});
