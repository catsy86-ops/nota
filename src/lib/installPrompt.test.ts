import { describe, expect, it } from "vitest";
import { usedLongEnough } from "./installPrompt";

const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
const note = (created: number, updated = created) => ({ createdAt: created, updatedAt: updated });

describe("usedLongEnough (2.2)", () => {
  it("dużo notatek z jednego dnia to jeden dzień używania", () => {
    expect(usedLongEnough([note(day(20, 8)), note(day(20, 9)), note(day(20, 22))], day(24))).toBe(false);
  });

  it("dzisiejszy dzień jeszcze się nie liczy: baner dopiero po trzecim dniu", () => {
    const notes = [note(day(20)), note(day(22)), note(day(24, 9))];
    expect(usedLongEnough(notes, day(24))).toBe(false);
    expect(usedLongEnough(notes, day(25))).toBe(true);
  });

  it("zmiana notatki w innym dniu też jest dniem używania", () => {
    expect(usedLongEnough([note(day(20), day(21)), note(day(20), day(23))], day(24))).toBe(true);
  });

  it("bez notatek nie ma banera", () => {
    expect(usedLongEnough([], day(24))).toBe(false);
  });
});
