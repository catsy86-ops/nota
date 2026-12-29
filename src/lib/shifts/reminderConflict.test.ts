import { describe, it, expect } from "vitest";
import { atWorkingHours, shiftEndFor } from "./reminderConflict";
import { DEFAULT_SHIFT_TYPES } from "./model";

const day = (h: number, m = 0) => new Date(2026, 9, 5, h, m).getTime();
const eight = DEFAULT_SHIFT_TYPES.find((t) => t.id === "e")!; // 8–16

describe("termin w czasie zmiany (K3.4)", () => {
  it("termin w godzinach zmiany to konflikt", () => {
    expect(atWorkingHours(day(10), eight)).toBe(true);
    expect(atWorkingHours(day(15, 59), eight)).toBe(true);
  });

  it("przed zmianą, po zmianie i w dniu bez zmiany nie ma konfliktu", () => {
    expect(atWorkingHours(day(7, 59), eight)).toBe(false);
    expect(atWorkingHours(day(16), eight)).toBe(false);
    expect(atWorkingHours(day(10), undefined)).toBe(false);
  });

  it("„Ustaw po zmianie”: koniec zmiany nie jest już konfliktem, a nocka kończy się następnego dnia", () => {
    const end = shiftEndFor(day(10), eight)!;
    expect(end.getTime()).toBe(day(16));
    expect(atWorkingHours(end.getTime(), eight)).toBe(false);
    expect(shiftEndFor(day(23), { ...eight, start: "22:00", end: "06:00" })).toEqual(new Date(2026, 9, 6, 6));
  });

  it("urlop nie ma godzin, więc nie ma konfliktu", () => {
    const leave = DEFAULT_SHIFT_TYPES.find((t) => t.id === "u")!;
    expect(atWorkingHours(day(10), leave)).toBe(false);
  });
});
