import { describe, expect, it } from "vitest";
import { TEST_EMPTY_SHIFT_DATA, TEST_SHIFT_TYPES } from "@/lib/shifts/testShiftTypes";
import type { ShiftData } from "@/lib/shifts/model";
import type { JournalEntry } from "./journalEntry";
import type { SiteCard } from "./sites";
import { weekPlan } from "./weekPlan";

// Środa 16.12.2026, 10:00; tydzień pn 14.12 – nd 20.12.
const NOW = new Date(2026, 11, 16, 10, 0);
const [day, , , leave] = TEST_SHIFT_TYPES;
const shifts = (days: ShiftData["days"]): ShiftData => ({ ...TEST_EMPTY_SHIFT_DATA, types: TEST_SHIFT_TYPES, days });
const d = { type: day.id };
const card = (name: string, extra: object = {}) => ({ name, shortages: [], service: [], ...extra }) as unknown as SiteCard;
const entry = (id: string, date: number, siteId: string) =>
  ({ id, at: new Date(2026, 11, date, 9, 0).getTime(), kind: "ok", topic: null, text: "Pion", site: "", siteId, checked: [], images: [] }) as JournalEntry;
const work = (sites: Record<string, SiteCard>, journal: JournalEntry[] = [], jobs = new Map()) => ({ sites, journal, jobs });

describe("weekPlan („Ten tydzień”)", () => {
  it("siedem dni od poniedziałku; dni za nami do przepracowanych, trwająca zmiana i dalsze do zaplanowanych", () => {
    const plan = weekPlan("2026-12-16", shifts({ "2026-12-13": d, "2026-12-14": d, "2026-12-15": d, "2026-12-16": d, "2026-12-18": d, "2026-12-21": d }), null, NOW);
    expect(plan.days.map((x) => x.key)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect([plan.done, plan.ahead]).toEqual([960, 960]);
    expect(plan.days[0].shift).toMatchObject({ short: day.short, hours: `${day.start}–${day.end}`, minutes: 480 });
    expect(plan.days[3].shift).toBeNull();
  });

  it("po końcu dzisiejszej zmiany dzień przechodzi do przepracowanych", () => {
    const plan = weekPlan("2026-12-16", shifts({ "2026-12-16": d }), null, new Date(2026, 11, 16, 15, 0));
    expect([plan.done, plan.ahead]).toEqual([480, 0]);
  });

  it("nieobecność ma nazwę bez godzin i nie wchodzi do sumy; notatka dnia zostaje", () => {
    const plan = weekPlan("2026-12-16", shifts({ "2026-12-18": { type: leave.id, note: " Lekarz " } }), null, NOW);
    expect(plan.days[4]).toMatchObject({ shift: { name: leave.name, hours: null, minutes: 0 }, note: "Lekarz" });
    expect(plan.ahead).toBe(0);
  });

  it("dostawy, serwis i zlecenia w swoim dniu, bez zarchiwizowanych budów", () => {
    const due = new Date(2026, 11, 17).getTime();
    const extra = {
      shortages: [{ id: "1", text: "Rura", qty: "", status: "ordered", at: 1, due }, { id: "2", text: "Kolano", qty: "", status: "missing", at: 1, due }],
      service: [{ id: "s", text: "Przegląd", at: 1, due: "2026-12-18" }, { id: "t", text: "Zrobione", at: 1, due: "2026-12-18", done: 2 }],
    };
    const jobs = new Map([["a", { status: "booked" as const, term: "2026-12-19T08:30" }]]);
    const { days } = weekPlan("2026-12-16", shifts({}), work({ a: card("Lipowa", extra), b: card("Stara", { ...extra, archived: 1 }) }, [], jobs), NOW);
    expect(days[3].deliveries).toEqual([{ siteId: "a", name: "Lipowa", count: 1 }]);
    expect(days[4].services).toEqual([{ siteId: "a", name: "Lipowa", count: 1 }]);
    expect(days[5].jobs).toEqual([expect.objectContaining({ name: "Lipowa", time: "08:30" })]);
  });

  it("budowa z wpisu dostaje godziny zmiany tego dnia", () => {
    const { days } = weekPlan("2026-12-16", shifts({ "2026-12-14": d }), work({ a: card("Lipowa") }, [entry("1", 14, "a")]), NOW);
    expect(days[0].sites).toEqual([expect.objectContaining({ siteId: "a", site: "Lipowa", minutes: 480 })]);
    expect(days[1].sites).toEqual([]);
  });
});
