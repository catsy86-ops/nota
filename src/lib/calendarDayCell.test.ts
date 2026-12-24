import { describe, expect, it } from "vitest";
import { dayCellLabel, shiftBarBackground } from "./calendarDayCell";
import type { ShiftType } from "@/lib/shifts/model";

const work: ShiftType = { id: "d", name: "Dzień", short: "D", color: "#f59e0b", start: "07:00", end: "15:00", breakMin: 0 };
const leave: ShiftType = { ...work, id: "u", name: "Urlop", short: "U", color: "#10b981", kind: "absence" };
const day = new Date(2026, 9, 5);

describe("dayCellLabel — opis dnia dla czytnika", () => {
  it("pusty dzień", () => {
    expect(dayCellLabel({ day, today: false, terms: 0 })).toBe("poniedziałek, 5 października 2026, brak terminów");
  });

  it("nazwa i godziny zmiany są w opisie, nie tylko w kolorze paska", () => {
    expect(dayCellLabel({ day, today: false, shift: work, terms: 2 })).toBe("poniedziałek, 5 października 2026, zmiana: Dzień 07:00–15:00, 2 terminy");
    expect(dayCellLabel({ day, today: false, shift: leave, terms: 0 })).toContain("zmiana: Urlop,");
  });

  it("kolejność: dziś, święto, zmiana, Praca, terminy", () => {
    expect(dayCellLabel({ day, today: true, holiday: "Święto", shift: work, work: "1 dostawa", terms: 1 }))
      .toBe("poniedziałek, 5 października 2026, dziś, Święto, zmiana: Dzień 07:00–15:00, 1 dostawa, 1 termin");
  });
});

describe("shiftBarBackground — pasek zmiany", () => {
  it("praca: pełny kolor zmiany", () => {
    expect(shiftBarBackground(work)).toBe("#f59e0b");
  });

  it("urlop i dzień wolny: pasek przerywany w kolorze zmiany", () => {
    expect(shiftBarBackground(leave)).toBe("repeating-linear-gradient(90deg, #10b981 0 6px, transparent 6px 10px)");
    expect(shiftBarBackground({ color: "#64748b", dayOff: true })).toContain("repeating-linear-gradient");
  });
});
