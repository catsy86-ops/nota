import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createYShifts } from "./yShifts";
import { dayShifts, migrate, rawDays, secondShiftKey, type DayEntry, type ShiftData, type ShiftType } from "./model";
import { currentAndNextShift, monthSummary, monthSummaryToDate, recentlyEndedShift, shiftOccurrenceOn, shiftOccurrencesOn, shortRests, todayShiftDone } from "./summary";
import { planPaste, planSwap, planTransfer, planWeekCopy } from "./move";
import { shiftsOverlap } from "./time";
import { buildShiftsIcs, cancelledShiftDays, exportableShiftDays } from "./ics";
import { buildTimesheetCsv, timesheetDays } from "./timesheet";
import { planShiftsFromCsv } from "./csvShifts";
import { monthImageLayout } from "./monthImage";
import { weekDayMinutes, yearDayMinutes } from "./yearCharts";
import { eveningNudgeFor } from "./eveningNudge";
import { searchShiftDays } from "./searchDays";
import { tomorrowLine } from "@/lib/todayTomorrow";
import { shiftPresets } from "@/lib/reminderShiftPresets";
import { shiftPieces } from "@/lib/dayTimeline";
import { workOn } from "@/lib/study/report";
import { reportDueMinute } from "@/lib/study/reportNudge";
import { weekPlan } from "@/lib/study/weekPlan";

const TYPES: ShiftType[] = [
  { id: "r", name: "Rano", short: "R", color: "#3b82f6", start: "06:00", end: "10:00", breakMin: 0, kind: "work" },
  { id: "p", name: "Popołudnie", short: "P", color: "#ec4899", start: "16:00", end: "20:00", breakMin: 0, kind: "work", rate: 50 },
  { id: "e", name: "Dniówka", short: "8", color: "#14b8a6", start: "08:00", end: "16:00", breakMin: 0, kind: "work" },
  { id: "l4", name: "L4", short: "L4", color: "#64748b", start: "08:00", end: "16:00", breakMin: 0, kind: "absence" },
];
const D = "2026-11-10"; // wtorek
const NEXT = "2026-11-11";
const data = (days: Record<string, DayEntry>, second?: Record<string, DayEntry>, extra: Partial<ShiftData> = {}) =>
  migrate({ version: 2, types: TYPES, days, second, hourlyRate: 30, ...extra });
const typesById = new Map(TYPES.map((t) => [t.id, t]));
const november = (d: ShiftData) => monthSummary(d, 2026, 10);
const at = (key: string, h: number, m = 0) => { const [y, mo, d] = key.split("-").map(Number); return new Date(y, mo - 1, d, h, m); };

/** Grafik w dokumencie z rodzajami testu. */
function grafik(doc = new Y.Doc()) {
  const y = createYShifts(doc);
  if (!doc.getMap("shiftMeta").has("typesInit")) y.replaceAll(data({}));
  return { doc, y, raw: doc.getMap<DayEntry>("shiftDays") };
}

/** Odczyt i edycja starszej wersji: mapa dni bez wiedzy o dopisku „#2” (`toEntry` i `DAY_KEY` sprzed zmiany). */
const oldRead = (raw: Y.Map<DayEntry>) => Object.fromEntries([...raw.entries()].filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k)));

describe("druga zmiana dnia — zapis i zgodność", () => {
  it("dane bez drugiej zmiany czytają się i liczą jak dotąd", () => {
    const d = data({ [D]: { type: "e", extraMin: 60 }, [NEXT]: { type: "l4" } });
    expect(d.second).toBeUndefined();
    expect(rawDays(d)).toBe(d.days);
    expect(november(d)).toMatchObject({ daysWorked: 1, minutes: 540, dailyOvertimeMinutes: 60, absenceDays: 1 });
  });

  it("druga zmiana leży pod osobnym kluczem, a starsza wersja widzi tylko pierwszą", () => {
    const { y, raw } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p", note: "zlecenie" });
    expect(y.get().days[D]).toEqual({ type: "r" });
    expect(y.get().second).toEqual({ [D]: { type: "p", note: "zlecenie" } });
    expect(oldRead(raw)).toEqual({ [D]: { type: "r" } });
  });

  it("edycja pierwszej zmiany na starszej wersji nie kasuje drugiej", () => {
    const { y, raw } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    raw.set(D, { type: "e", note: "stary telefon" });
    expect(y.get().days[D].type).toBe("e");
    expect(y.get().second?.[D]).toEqual({ type: "p" });
  });

  it("dzień wyczyszczony na starszej wersji: druga zmiana zostaje jako jedyna, a następny zapis porządkuje dokument", () => {
    const { y, raw } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    raw.delete(D);
    expect(y.get().days[D]).toEqual({ type: "p" });
    expect(y.get().second).toBeUndefined();
    y.setDayEntry(D, { type: "p", note: "x" });
    expect([...raw.keys()]).toEqual([D]);
    expect(y.get().days[D]).toEqual({ type: "p", note: "x" });
  });

  it("dwa telefony: pierwsza zmiana z jednego i druga z drugiego scalają się", () => {
    const a = grafik();
    a.y.setDayEntry(D, { type: "r" });
    const b = grafik((() => { const d = new Y.Doc(); Y.applyUpdate(d, Y.encodeStateAsUpdate(a.doc)); return d; })());
    b.y.setDayEntry(secondShiftKey(D), { type: "p" });
    a.y.setDayEntry(D, { type: "e" });
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(a.y.get()).toEqual(b.y.get());
    expect([a.y.get().days[D].type, a.y.get().second?.[D].type]).toEqual(["e", "p"]);
  });

  it("nieznane pola drugiej zmiany przeżywają zapis", () => {
    const { y, raw } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    raw.set(secondShiftKey(D), { type: "p", xFuture: 1 } as DayEntry);
    y.setDayEntry(D, { type: "r" }, { type: "p", note: "n" });
    expect(raw.get(secondShiftKey(D))).toEqual({ type: "p", note: "n", xFuture: 1 });
  });

  it("usunięcie drugiej i pierwszej zmiany da się cofnąć", () => {
    const { y } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    const both = y.get();
    const noSecond = y.writeDays({ [secondShiftKey(D)]: null });
    expect(y.get().second).toBeUndefined();
    y.writeDays(noSecond);
    expect(y.get()).toEqual(both);
    const noFirst = y.writeDays({ [D]: null });
    expect(y.get().days[D]).toEqual({ type: "p" });
    y.writeDays(noFirst);
    expect(y.get()).toEqual(both);
  });

  it("gumka czyści cały dzień, inny rodzaj pracy zostawia drugą zmianę, a L4 zastępuje obie z sumą godzin", () => {
    const { y } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    y.setDayShift(D, "e");
    expect(y.get().second?.[D]).toEqual({ type: "p" });
    y.setDayShift(D, "l4");
    expect(y.get().days[D]).toEqual({ type: "l4", plannedMin: 12 * 60 });
    expect(y.get().second).toBeUndefined();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    y.setDayShift(D, null);
    expect([y.get().days[D], y.get().second]).toEqual([undefined, undefined]);
  });

  it("zmiana godzin rodzaju zapamiętuje minione drugie zmiany, a usunięcie rodzaju zabiera je i oddaje", () => {
    const { y } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    y.saveShiftType({ ...TYPES[1], end: "21:00" }, NEXT);
    expect(y.get().second?.[D].hours).toEqual({ start: "16:00", end: "20:00", breakMin: 0 });
    const removed = y.deleteShiftType("p")!;
    expect(y.get().second).toBeUndefined();
    y.restoreShiftType(removed);
    expect(y.get().second?.[D].type).toBe("p");
  });

  it("kopia niesie drugą zmianę, a dokładanie danych nie miesza jej z cudzym dniem", () => {
    const { y } = grafik();
    y.setDayEntry(D, { type: "r" }, { type: "p" });
    const dump = migrate(JSON.parse(JSON.stringify(y.get())));
    const fresh = grafik();
    fresh.y.replaceAll(dump);
    expect(fresh.y.get().second).toEqual({ [D]: { type: "p" } });
    const merged = grafik();
    merged.y.mergeIn(dump);
    expect(merged.y.get().second).toEqual({ [D]: { type: "p" } });
    const taken = grafik();
    taken.y.setDayEntry(D, { type: "e" });
    taken.y.mergeIn(dump);
    expect(taken.y.get().second).toBeUndefined();
  });
});

describe("druga zmiana dnia — sumy", () => {
  const two = data({ [D]: { type: "r" } }, { [D]: { type: "p" } });

  it("godziny, zarobek i liczba zmian biorą obie, dzień pracy liczy się raz", () => {
    expect(november(two)).toMatchObject({ daysWorked: 1, minutes: 480, basePay: 4 * 30 + 4 * 50, dailyOvertimeMinutes: 0 });
    expect(november(two).byType.map((t) => [t.type.id, t.count])).toEqual([["r", 1], ["p", 1]]);
    expect(monthSummaryToDate(two, 2026, 10, D).minutes).toBe(480);
    expect(monthSummaryToDate(two, 2026, 10, "2026-11-09").minutes).toBe(0);
    expect(yearDayMinutes(two, 2026).get(D)).toBe(480);
    expect(weekDayMinutes(two, at(D, 12))[1]).toBe(480);
  });

  it("stawka od miesiąca obejmuje drugą zmianę bez własnej stawki", () => {
    const d = data({ [D]: { type: "r" } }, { [D]: { type: "e" } }, { rateUntil: { "2026-11": 20 } });
    expect(november(d).basePay).toBe(12 * 20);
  });

  it("nadgodziny dobowe liczą się z obu zmian razem", () => {
    const d = data({ [D]: { type: "e" } }, { [D]: { type: "p" } });
    expect(november(d).dailyOvertimeMinutes).toBe(240);
    // System równoważny: 12 h z grafiku mieści się w normie dobowej.
    expect(november({ ...d, workSystem: "equivalent" }).dailyOvertimeMinutes).toBe(0);
  });

  it("popołudniowa zmiana nie zaczyna własnej doby: dniówka nazajutrz to nie nadgodziny", () => {
    const d = data({ [D]: { type: "r" }, [NEXT]: { type: "e" } }, { [D]: { type: "p" } });
    expect(november(d).dailyOvertimeMinutes).toBe(0);
  });

  it("przerwa między zmianami dnia nie jest krótkim odpoczynkiem; liczy się od końca drugiej", () => {
    expect(shortRests(two)).toEqual([]);
    const d = data({ [D]: { type: "r" }, [NEXT]: { type: "r" } }, { [D]: { type: "p" } });
    expect(shortRests(d)).toEqual([{ dayKey: NEXT, restMinutes: 600 }]);
  });

  it("nakładające się zmiany liczą się w całości, a wspólny czas jest znany", () => {
    expect(shiftsOverlap(TYPES[2], { start: "14:00", end: "18:00" })).toEqual({ from: 14 * 60, to: 16 * 60 });
    expect(shiftsOverlap(TYPES[2], TYPES[1])).toBeNull();
    expect(shiftsOverlap({ ...TYPES[2], extraMin: 30 }, TYPES[1])).toEqual({ from: 960, to: 990 });
    const d = data({ [D]: { type: "e" } }, { [D]: { type: "e", hours: { start: "14:00", end: "18:00", breakMin: 0 }, customHours: true } });
    expect(november(d).minutes).toBe(12 * 60);
  });

  it("nieobecność z dodatkową pracą: norma maleje raz, godziny drugiej zmiany się liczą", () => {
    const d = data({ [D]: { type: "l4" } }, { [D]: { type: "p" } });
    expect(november(d)).toMatchObject({ absenceDays: 1, daysWorked: 1, minutes: 240 });
    expect(november(d).normMinutes).toBe(november(data({ [D]: { type: "l4" } })).normMinutes);
  });

  it("zmiany dnia są w kolejności godzin, także gdy wcześniejsza została dopisana jako druga", () => {
    const d = data({ [D]: { type: "p" } }, { [D]: { type: "r" } });
    expect(dayShifts(d, typesById, D).map((s) => [s.type.id, s.second])).toEqual([["r", true], ["p", undefined]]);
  });
});

describe("druga zmiana dnia — „teraz”, przenoszenie i eksport", () => {
  const two = data({ [D]: { type: "r" } }, { [D]: { type: "p" } });

  it("trwająca, następna i zakończona zmiana", () => {
    expect(currentAndNextShift(two, at(D, 7))).toMatchObject({ current: { type: { id: "r" } }, next: { type: { id: "p" }, second: true } });
    expect(currentAndNextShift(two, at(D, 12))).toMatchObject({ current: null, next: { type: { id: "p" } } });
    expect(currentAndNextShift(two, at(D, 17)).current?.second).toBe(true);
    expect(recentlyEndedShift(two, at(D, 21))?.type.id).toBe("p");
    expect([todayShiftDone(two, at(D, 12)), todayShiftDone(two, at(D, 20))]).toEqual([false, true]);
    expect(shiftOccurrencesOn(two, D)).toHaveLength(2);
    expect(shiftOccurrenceOn(two, D)?.type.id).toBe("r");
    expect(shiftOccurrenceOn(two, secondShiftKey(D))?.type.id).toBe("p");
    expect(shiftPresets(two, at(D, 7))[0].at).toEqual(at(D, 20));
  });

  it("przeniesienie, kopia, zamiana i wklejenie zabierają obie zmiany", () => {
    const raw = rawDays(two);
    const k2 = secondShiftKey;
    expect(planTransfer(raw, D, NEXT, "move", D)).toEqual({ [D]: null, [k2(D)]: null, [NEXT]: { type: "r" }, [k2(NEXT)]: { type: "p" } });
    expect(planTransfer({ ...raw, [NEXT]: { type: "e" } }, NEXT, D, "copy", D)).toEqual({ [D]: { type: "e" }, [k2(D)]: null });
    expect(planTransfer({ ...raw, [NEXT]: { type: "r" }, [k2(NEXT)]: { type: "p" } }, D, NEXT, "copy", D)).toBeNull();
    expect(planSwap({ ...raw, [NEXT]: { type: "e" } }, D, NEXT, D)?.changes).toEqual({ [NEXT]: { type: "r" }, [k2(NEXT)]: { type: "p" }, [D]: { type: "e" }, [k2(D)]: null });
    expect(planPaste({}, { type: "r" }, NEXT, D, { type: "p" })).toEqual({ [NEXT]: { type: "r" }, [k2(NEXT)]: { type: "p" } });
    expect(planWeekCopy(raw, D, D)).toMatchObject({ copied: 1, overwritten: 0, changes: { "2026-11-17": { type: "r" }, "2026-11-17#2": { type: "p" } } });
  });

  it("kalendarz .ics dostaje dwa wydarzenia i odwołuje usuniętą drugą zmianę", () => {
    const keys = exportableShiftDays(two, "2026-11-01");
    expect(keys).toEqual([D, secondShiftKey(D)]);
    const ics = buildShiftsIcs(two, keys, { now: 0 });
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART:20261110T160000");
    const one = data({ [D]: { type: "r" } });
    expect(cancelledShiftDays(one, keys, "2026-11-01")).toEqual([secondShiftKey(D)]);
    expect(buildShiftsIcs(one, [D], { now: 0, cancelled: [secondShiftKey(D)] })).toContain("DTSTART;VALUE=DATE:20261110");
  });

  it("karta czasu ma dwa wiersze dnia, a import oddaje obie zmiany z godzinami", () => {
    const own = data({ [D]: { type: "e", hours: { start: "06:00", end: "10:00", breakMin: 0 }, customHours: true } }, { [D]: { type: "e", note: "zlecenie" } });
    expect(timesheetDays(own, 2026, 10).map((d) => [d.key, d.start])).toEqual([[D, "06:00"], [D, "08:00"]]);
    const plan = planShiftsFromCsv(buildTimesheetCsv(own, 2026, 10), { days: {}, types: TYPES })!;
    expect(plan.imported).toBe(1);
    expect(plan.changes).toEqual(rawDays(own));
  });

  it("obraz miesiąca, wyszukiwanie i zapowiedzi pokazują obie", () => {
    const cell = monthImageLayout(two, 2026, 10).weeks.flat().find((c) => c.day === 10);
    expect(cell).toMatchObject({ label: "R", second: { label: "P", color: "#ec4899" } });
    expect(searchShiftDays("popołudnie", two.days, typesById, at(D, 0), two.second)[0]?.shiftLabel).toBe("Rano 06:00–10:00 i Popołudnie 16:00–20:00");
    expect(eveningNudgeFor(at("2026-11-09", 20), "20:00", null, two.days, typesById, two.second)?.title).toBe("Jutro: Rano 06:00–10:00 i Popołudnie 16:00–20:00");
    expect(tomorrowLine(two.days[D], TYPES, 0, two.second?.[D])).toBe("Jutro: R 06:00–10:00 i P 16:00–20:00");
    expect(shiftPieces({ ...TYPES[0], second: TYPES[1] })).toEqual([{ from: 360, to: 600, work: true }, { from: 960, to: 1200, work: true, color: "#ec4899" }]);
  });

  it("Praca: godziny dnia, pora raportu i „Ten tydzień” liczą obie zmiany", () => {
    expect(workOn(two, D)).toEqual({ label: "Rano 06:00–10:00, Popołudnie 16:00–20:00", minutes: 480 });
    expect(reportDueMinute(two, D)).toBe(20 * 60);
    const day = weekPlan(D, two, null, at(D, 12)).days[1];
    expect(day.shift?.minutes).toBe(480);
    expect(day.second?.hours).toBe("16:00–20:00");
  });
});
