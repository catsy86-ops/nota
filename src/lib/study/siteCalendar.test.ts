import { describe, expect, it } from "vitest";
import type { JournalEntry } from "./journalEntry";
import { latestMonth, monthGrid, shiftMonth } from "./siteCalendar";

const at = (d: number, h = 9) => new Date(2026, 11, d, h).getTime();
const e = (d: number, over: Partial<JournalEntry> = {}) => ({ at: at(d), kind: "ok", ...over }) as JournalEntry;

describe("kalendarz budowy (P4.3)", () => {
  it("grudzień 2026: tygodnie od poniedziałku, liczby i znaczniki dni", () => {
    const weeks = monthGrid(2026, 11, [e(2), { at: at(2, 15), kind: "ok" } as JournalEntry, e(3, { decidedBy: "Inwestor" }), e(4, { extraWork: true }), e(5, { kind: "problem" }), e(6, { kind: "problem", resolved: at(7) })]);
    expect(weeks[0][0]).toMatchObject({ key: "2026-11-30", inMonth: false });
    expect(weeks[0][2]).toMatchObject({ key: "2026-12-02", count: 2, decision: false });
    expect(weeks[0][3]).toMatchObject({ day: 3, decision: true });
    expect(weeks[0][4]).toMatchObject({ day: 4, extra: true });
    expect(weeks[0][5]).toMatchObject({ day: 5, problem: true });
    expect(weeks[0][6]).toMatchObject({ day: 6, problem: false, count: 1 });
    expect(weeks).toHaveLength(5);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });

  it("miesiąc ostatniego wpisu i przesuwanie przez rok", () => {
    expect(latestMonth([e(2), { at: new Date(2027, 0, 5).getTime() }], 0)).toEqual({ year: 2027, month: 0 });
    expect(latestMonth([], new Date(2026, 4, 1).getTime())).toEqual({ year: 2026, month: 4 });
    expect(shiftMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
  });
});
