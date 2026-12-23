import { describe, expect, it } from "vitest";
import type { ShiftData } from "./model";
import { sundaysWithoutBreak, yearOvertimeWarning } from "./lawWarnings";
import { monthSummary, yearOvertimeMinutes } from "./summary";
import { TEST_EMPTY_SHIFT_DATA, TEST_SHIFT_TYPES } from "./testShiftTypes";

const withDays = (days: ShiftData["days"]): ShiftData => ({ ...TEST_EMPTY_SHIFT_DATA, types: TEST_SHIFT_TYPES, days });
const on = (...keys: string[]): ShiftData["days"] => Object.fromEntries(keys.map((k) => [k, { type: "d" }]));

// Niedziele: 4, 11, 18, 25 października i 1 listopada 2026. Zmiana „d” to 6:00–14:00.
describe("wolna niedziela raz na 4 tygodnie (art. 151¹² KP)", () => {
  it("czwarta przepracowana z rzędu jest oznaczona, także przez granicę miesiąca", () => {
    const data = withDays(on("2026-10-04", "2026-10-11", "2026-10-18", "2026-10-25", "2026-11-01"));
    expect(sundaysWithoutBreak(data, 2026, 9)).toEqual(["2026-10-25"]);
    expect(sundaysWithoutBreak(data, 2026, 10)).toEqual(["2026-11-01"]);
  });

  it("jedna wolna niedziela przerywa ciąg", () => {
    expect(sundaysWithoutBreak(withDays(on("2026-10-04", "2026-10-11", "2026-10-25", "2026-11-01")), 2026, 9)).toEqual([]);
  });

  it("nocka z soboty do 6:00 nie zajmuje niedzieli", () => {
    const night = TEST_SHIFT_TYPES.find((t) => t.start === "22:00" && t.end === "06:00")!;
    const days = Object.fromEntries(["2026-10-03", "2026-10-10", "2026-10-17", "2026-10-24"].map((k) => [k, { type: night.id }]));
    expect(sundaysWithoutBreak(withDays(days), 2026, 9)).toEqual([]);
  });
});

describe("roczny limit 150 h nadgodzin (art. 151 § 3 KP)", () => {
  // Nadgodziny dobowe: 8 h zmiany + `extraMin`.
  const year = (days: number, extraMin: number) => withDays(Object.fromEntries(Array.from({ length: days }, (_, i) => {
    const d = new Date(2026, Math.floor(i / 10), 1 + (i % 10));
    return [`2026-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, { type: "d", extraMin }];
  })));

  it("poniżej 120 h nic, od 120 h blisko, ponad 150 h przekroczenie", () => {
    expect(yearOvertimeWarning(year(20, 120), 2026, 11)).toBeNull();
    expect(yearOvertimeWarning(year(65, 120), 2026, 11)).toEqual({ minutes: 130 * 60, over: false });
    expect(yearOvertimeWarning(year(80, 120), 2026, 11)).toEqual({ minutes: 160 * 60, over: true });
  });

  it("suma roku to suma podsumowań miesięcy, także gdy okres przechodzi przez Nowy Rok", () => {
    const days = Object.fromEntries(Array.from({ length: 600 }, (_, i) => new Date(2025, 5, 1 + i)).filter((d) => d.getDay() !== 0)
      .map((d) => [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, { type: "d", extraMin: d.getDate() % 3 === 0 ? 45 : 0 }]));
    for (const [settlementMonths, settlementStart] of [[1, 0], [3, 1], [4, 2]] as const) {
      const data = { ...withDays(days), settlementMonths, settlementStart };
      for (const to of [0, 5, 11]) {
        const months = Array.from({ length: to + 1 }, (_, m) => monthSummary(data, 2026, m).overtimeMinutes);
        expect(yearOvertimeMinutes(data, 2026, to)).toBe(months.reduce((a, b) => a + b, 0));
      }
      expect(yearOvertimeMinutes(data, 2026, 11)).toBeGreaterThan(0);
    }
  });

  it("liczy tylko do pokazanego miesiąca", () => {
    expect(yearOvertimeWarning(year(80, 120), 2026, 2)).toBeNull();
  });
});
