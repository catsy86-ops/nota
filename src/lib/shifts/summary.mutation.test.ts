import { describe, expect, it } from "vitest";
import type { ShiftData, ShiftType } from "./model";
import { currentAndNextShift, monthSummary, recentlyEndedShift, shiftOccurrenceOn, weeklyRestShort } from "./summary";
import { TEST_EMPTY_SHIFT_DATA, TEST_SHIFT_TYPES } from "./testShiftTypes";

// A4.7 (testy mutacyjne, 2026-12-02): przypadki dopisane po przeglądzie mutantów, które przeżyły w `summary.ts`
// (Stryker, `stryker.config.json`). Każdy blok mówi, której pomyłki w kodzie nie łapały wcześniejsze testy.
// Mutanty równoważne (bez testu): w dobie pracowniczej mieści się najwyżej jedna następna zmiana (dni są kluczem),
// więc `headOt[j]` w pętli `later` jest zawsze 0, a `over += take` i `break` nie mają drugiego obrotu.

const day = TEST_SHIFT_TYPES.find((t) => t.id === "d")!;
const custom = (id: string, start: string, end: string): ShiftType => ({ ...day, id, start, end });
const data = (patch: Partial<ShiftData>): ShiftData => ({ ...TEST_EMPTY_SHIFT_DATA, ...patch });
const withTypes = (...extra: ShiftType[]) => [...TEST_SHIFT_TYPES, ...extra];

describe("nadgodziny dobowe (mutanty: limit systemu równoważnego, nadwyżka w dobie)", () => {
  it("system równoważny: limit to godziny z grafiku, ale nie mniej niż 8 h i nie więcej niż 12 h", () => {
    const thirteen = custom("t", "07:00", "20:00");
    const six = custom("s", "06:00", "12:00");
    const eq = (t: ShiftType, extraMin?: number) =>
      monthSummary(data({ types: withTypes(t), workSystem: "equivalent", days: { "2026-10-05": { type: t.id, ...(extraMin ? { extraMin } : {}) } } }), 2026, 9).dailyOvertimeMinutes;
    expect(eq(thirteen)).toBe(60);
    expect(eq(six, 120)).toBe(0);
    expect(eq(six, 180)).toBe(60);
  });

  it("krótka zmiana i następna w tej samej dobie: nadgodziny to tylko nadwyżka ponad 8 h", () => {
    // 18–22 (4 h) w poniedziałek, 6–14 we wtorek w dobie poniedziałkowej (do 18:00): 12 h w dobie = 4 h nadgodzin.
    const short = custom("s", "18:00", "22:00");
    const s = monthSummary(data({ types: withTypes(short), days: { "2026-10-05": { type: "s" }, "2026-10-06": { type: "d" } } }), 2026, 9);
    expect(s.dailyOvertimeMinutes).toBe(240);
  });

  it("najpierw koniec własnej zmiany, potem początek następnej — ma to znaczenie dla dodatku", () => {
    // Sob. 6–15 (9 h), nd. 5–13 w dobie sobotniej (do 6:00): 2 h nadgodzin = sob. 14–15 (50%) i nd. 5–6 (noc, 100%).
    const early = custom("e", "05:00", "13:00");
    const s = monthSummary(data({ types: withTypes(early), hourlyRate: 60, days: { "2026-10-03": { type: "d", extraMin: 60 }, "2026-10-04": { type: "e" } } }), 2026, 9);
    expect(s.dailyOvertimeMinutes).toBe(120);
    expect(s.overtime100Minutes).toBe(60);
  });
});

describe("zmiana dnia, bieżąca, następna i zakończona (mutanty granic i kluczy dnia)", () => {
  const night = TEST_SHIFT_TYPES.find((t) => t.id === "n")!;

  it("shiftOccurrenceOn: godziny z dopisanym czasem; dzień bez zmiany albo bez godzin — null", () => {
    const d = data({ types: withTypes(custom("x", "", "")), days: { "2026-10-05": { type: "d", extraMin: 60 }, "2026-10-06": { type: "x" } } });
    const occ = shiftOccurrenceOn(d, "2026-10-05")!;
    expect([occ.start, occ.end]).toEqual([new Date(2026, 9, 5, 6), new Date(2026, 9, 5, 15)]);
    expect(shiftOccurrenceOn(d, "2026-10-06")).toBeNull();
    expect(shiftOccurrenceOn(d, "2026-10-07")).toBeNull();
  });

  it("początek zmiany to już „trwa”, koniec — już nie", () => {
    const d = data({ days: { "2026-10-05": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 6)).current?.dayKey).toBe("2026-10-05");
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 14)).current).toBeNull();
  });

  it("następna to najbliższa przyszła, nie zakończona wczoraj ani dalsza", () => {
    const d = data({ days: { "2026-10-04": { type: "d" }, "2026-10-07": { type: "d" }, "2026-10-09": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 12)).next?.dayKey).toBe("2026-10-07");
  });

  it("zmiana dokładnie na końcu horyzontu jeszcze się liczy", () => {
    const d = data({ days: { "2026-10-15": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 12), 10).next?.dayKey).toBe("2026-10-15");
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 12), 9).next).toBeNull();
  });

  it("zakończona: nocna z wczoraj, granice okna łaski, najnowsza z dwóch", () => {
    const d = data({ types: withTypes(night), days: { "2026-10-04": { type: "n" } } });
    expect(recentlyEndedShift(d, new Date(2026, 9, 5, 7))?.dayKey).toBe("2026-10-04");
    expect(recentlyEndedShift(d, new Date(2026, 9, 5, 6))?.dayKey).toBe("2026-10-04");
    expect(recentlyEndedShift(d, new Date(2026, 9, 5, 7), 60 * 60_000)).toBeNull();
    const two = data({ types: withTypes(custom("q", "06:30", "07:00")), days: { "2026-10-04": { type: "n" }, "2026-10-05": { type: "q" } } });
    expect(recentlyEndedShift(two, new Date(2026, 9, 5, 8))?.dayKey).toBe("2026-10-05");
  });
});

describe("odpoczynek tygodniowy: dokładnie 35 h wystarcza (mutant: <= zamiast <)", () => {
  it("przerwa sob. 14:00 → pn. 1:00 to 35 h — tydzień nie jest oznaczony", () => {
    // Październik 2026: tydzień okresu 1–7 (czw.–śr.).
    const early = custom("e", "01:00", "09:00");
    const days = { "2026-10-01": { type: "d" }, "2026-10-02": { type: "d" }, "2026-10-03": { type: "d" }, "2026-10-05": { type: "e" }, "2026-10-06": { type: "d" }, "2026-10-07": { type: "d" } };
    expect(weeklyRestShort(data({ types: withTypes(early), days }), "2026-10-")).toEqual([]);
    const later = custom("e", "01:01", "09:01");
    expect(weeklyRestShort(data({ types: withTypes(later), days }), "2026-10-")).toEqual([]);
    const sooner = custom("e", "00:59", "08:59");
    expect(weeklyRestShort(data({ types: withTypes(sooner), days }), "2026-10-")).toEqual([{ weekStart: "2026-10-01", restMinutes: 35 * 60 - 1 }]);
  });
});
