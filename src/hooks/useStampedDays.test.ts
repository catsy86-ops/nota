import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useStampedDays } from "./useStampedDays";
import type { DayEntry, ShiftType } from "@/lib/shifts";

const types = new Map<string, ShiftType>();
const day = (type: string) => ({ type }) as DayEntry;

describe("useStampedDays", () => {
  it("pędzel daje pieczątkę, a dni z fali cyklu jej nie dostają — także po końcu fali", () => {
    const start: Record<string, DayEntry> = {};
    const painted = { "2026-10-05": day("d") };
    const cycled = { ...painted, "2026-10-06": day("n") };
    const none = new Map<string, number>();
    const { result, rerender } = renderHook(({ days, wave }) => useStampedDays("m", days, types, wave), { initialProps: { days: start, wave: none } });
    expect(result.current.stamped.size).toBe(0);
    rerender({ days: painted, wave: none });
    expect([...result.current.stamped]).toEqual(["2026-10-05"]);
    rerender({ days: cycled, wave: new Map([["2026-10-06", 0]]) });
    expect(result.current.stamped.size).toBe(0);
    rerender({ days: cycled, wave: none });
    expect(result.current.stamped.size).toBe(0);
  });
});
