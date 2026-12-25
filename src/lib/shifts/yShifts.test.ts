import { describe, it, expect } from "vitest";
import * as Y from "yjs";
import { createYShifts } from "./yShifts";
import { DEFAULT_SHIFT_TYPES, migrate } from "./model";
import { TEST_SHIFT_TYPES, TEST_EMPTY_SHIFT_DATA } from "./testShiftTypes";

/** Dwa „telefony” i wymiana stanu w obie strony — jak po spotkaniu w sieci. */
function pair() {
  const a = new Y.Doc();
  const b = new Y.Doc();
  const sync = () => {
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)));
  };
  return { a: createYShifts(a), b: createYShifts(b), sync };
}

describe("Grafik w Yjs", () => {
  it("świeży dokument pokazuje startowe rodzaje, nic nie zapisując", () => {
    const doc = new Y.Doc();
    const s = createYShifts(doc);
    expect(s.get().types.map((t) => t.id)).toEqual(DEFAULT_SHIFT_TYPES.map((t) => t.id));
    expect(doc.getMap("shiftTypes").size).toBe(0);
  });

  it("Budowa dochodzi raz do istniejących rodzajów, nie wraca po usunięciu, pusty zestaw zostaje pusty", () => {
    const withTypes = createYShifts(new Y.Doc());
    withTypes.saveShiftType({ ...TEST_SHIFT_TYPES[0], name: "Ranna" });
    withTypes.deleteShiftType("b");
    // Zapis bez „b” — jak grafik sprzed dodania Budowy.
    expect(withTypes.get().types.some((t) => t.id === "b")).toBe(false);
    withTypes.addPresetOnce("presetBudowa", "b");
    expect(withTypes.get().types.at(-1)).toMatchObject({ id: "b", name: "Budowa", start: "07:00", end: "17:00" });
    withTypes.deleteShiftType("b");
    withTypes.addPresetOnce("presetBudowa", "b");
    expect(withTypes.get().types.some((t) => t.id === "b")).toBe(false);

    withTypes.deleteShiftType("e");
    withTypes.addPresetOnce("presetDniowka", "e");
    expect(withTypes.get().types.at(-1)).toMatchObject({ id: "e", name: "Dniówka", short: "8", start: "08:00", end: "16:00" });

    const empty = createYShifts(new Y.Doc());
    empty.replaceAll({ ...TEST_EMPTY_SHIFT_DATA, types: [] });
    empty.addPresetOnce("presetBudowa", "b");
    expect(empty.get().types).toEqual([]);
  });

  it("dni malowane na dwóch urządzeniach scalają się", () => {
    const { a, b, sync } = pair();
    a.setDayShift("2026-10-01", "d");
    b.setDayShift("2026-10-02", "n");
    sync();
    expect(a.get().days).toEqual({ "2026-10-01": { type: "d" }, "2026-10-02": { type: "n" } });
    expect(b.get().days).toEqual(a.get().days);
  });

  it("poprawka startowego rodzaju nie ginie przy spotkaniu ze świeżym urządzeniem", () => {
    const { a, b, sync } = pair();
    a.saveShiftType({ ...DEFAULT_SHIFT_TYPES[0], color: "#000000" });
    b.setDayShift("2026-10-01", "e");
    sync();
    expect(b.get().types[0].color).toBe("#000000");
    expect(b.get().types.map((t) => t.id)).toEqual(DEFAULT_SHIFT_TYPES.map((t) => t.id));
  });

  it("nowy rodzaj ląduje na końcu na obu urządzeniach", () => {
    const { a, b, sync } = pair();
    a.saveShiftType({ ...TEST_SHIFT_TYPES[0], id: "x", name: "Dwunastka" });
    sync();
    expect(b.get().types.at(-1)?.id).toBe("x");
  });

  it("Cofnij po usunięciu rodzaju nie kasuje dni dodanych w międzyczasie", () => {
    const { a, b, sync } = pair();
    a.setDayShift("2026-10-01", "e");
    sync();
    const removed = a.deleteShiftType("e")!;
    expect(removed.days).toEqual({ "2026-10-01": { type: "e" } });
    b.setDayShift("2026-10-05", "b");
    sync();
    a.restoreShiftType(removed);
    sync();
    expect(b.get().days).toEqual({ "2026-10-01": { type: "e" }, "2026-10-05": { type: "b" } });
    expect(b.get().types.some((t) => t.id === "e")).toBe(true);
  });

  it("cofnięcie dni przywraca tylko je, nie cały grafik", () => {
    const { a, b, sync } = pair();
    const before = a.writeDays({ "2026-10-01": { type: "d" }, "2026-10-02": null });
    b.setDayShift("2026-10-09", "n");
    sync();
    a.writeDays(before);
    expect(a.get().days).toEqual({ "2026-10-09": { type: "n" } });
  });

  it("migracja dokłada stare dane bez nadpisywania tego, co już przyszło", () => {
    const s = createYShifts(new Y.Doc());
    s.setDayShift("2026-10-01", "n");
    const old = { ...TEST_EMPTY_SHIFT_DATA, hourlyRate: 30, days: { "2026-10-01": { type: "d" }, "2026-10-02": { type: "d" } } };
    s.mergeIn(old, "tel-1");
    s.mergeIn(old, "tel-1");
    expect(s.isMerged("tel-1")).toBe(true);
    expect(s.isMerged("tel-2")).toBe(false);
    expect(s.get().days).toEqual({ "2026-10-01": { type: "n" }, "2026-10-02": { type: "d" } });
    expect(s.get().hourlyRate).toBe(30);
    expect(s.get().types).toHaveLength(TEST_SHIFT_TYPES.length);
  });

  it("zmiana godzin rodzaju nie przelicza dni sprzed dziś", () => {
    const s = createYShifts(new Y.Doc());
    const eight = DEFAULT_SHIFT_TYPES.find((t) => t.id === "e")!;
    s.setDayShift("2026-10-01", "e");
    s.setDayShift("2026-10-20", "e");
    s.saveShiftType({ ...eight, start: "07:00", end: "15:30" }, "2026-10-09");
    expect(s.get().days["2026-10-01"].hours).toEqual({ start: "08:00", end: "16:00", breakMin: 0 });
    expect(s.get().days["2026-10-20"].hours).toBeUndefined();
    // Druga zmiana godzin nie nadpisuje już zapamiętanych.
    s.saveShiftType({ ...eight, start: "09:00", end: "17:00" }, "2026-10-09");
    expect(s.get().days["2026-10-01"].hours?.start).toBe("08:00");
    // Zmiana nazwy czy koloru nie rusza dni.
    s.setDayShift("2026-10-02", "e");
    s.saveShiftType({ ...s.get().types.find((t) => t.id === "e")!, color: "#000000" }, "2026-10-09");
    expect(s.get().days["2026-10-02"].hours).toBeUndefined();
  });

  it("migawka ma stałą tożsamość, dopóki nic się nie zmieni", () => {
    const s = createYShifts(new Y.Doc());
    const first = s.get();
    expect(s.get()).toBe(first);
    s.setMeta("hourlyRate", 25);
    expect(s.get()).not.toBe(first);
    expect(s.get().hourlyRate).toBe(25);
  });
});

describe("pędzel przy zmianie rodzaju (plan 1.4)", () => {
  it("zostawia notatkę i szczegóły dnia, zdejmuje własne godziny", () => {
    const s = createYShifts(new Y.Doc());
    s.setDayEntry("2026-10-03", { type: "d", note: "wymiana koła", extraMin: 90, offSchedule: true, inLieu: true, hours: { start: "07:00", end: "15:00", breakMin: 0, breakAt: "" }, customHours: true });
    s.setDayShift("2026-10-03", "n");
    expect(s.get().days["2026-10-03"]).toEqual({ type: "n", note: "wymiana koła", extraMin: 90, offSchedule: true, inLieu: true });
  });

  it("ta sama zmiana nic nie zmienia, a czyszczenie usuwa dzień", () => {
    const s = createYShifts(new Y.Doc());
    s.setDayEntry("2026-10-03", { type: "d", extraMin: 30 });
    s.setDayShift("2026-10-03", "d");
    expect(s.get().days["2026-10-03"]).toEqual({ type: "d", extraMin: 30 });
    s.setDayShift("2026-10-03", null);
    expect(s.get().days["2026-10-03"]).toBeUndefined();
  });
});

describe("leaveDays w dokumencie Yjs", () => {
  it("jest zapisywany jako meta i scala się między urządzeniami", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const sa = createYShifts(a);
    const sb = createYShifts(b);
    expect(sa.get().leaveDays).toBe(20);
    sa.setMeta("leaveDays", 26);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(sb.get().leaveDays).toBe(26);
  });

  it("śmieci od peera wracają do 20", () => {
    const doc = new Y.Doc();
    const s = createYShifts(doc);
    doc.getMap("shiftMeta").set("leaveDays", "dużo");
    expect(s.get().leaveDays).toBe(20);
  });

  it("przywrócenie kopii i migracja ze starego zapisu przenoszą wymiar", () => {
    const s = createYShifts(new Y.Doc());
    s.replaceAll(migrate({ leaveDays: 26 }));
    expect(s.get().leaveDays).toBe(26);
    const t = createYShifts(new Y.Doc());
    t.mergeIn(migrate({ leaveDays: 26 }), "dev");
    expect(t.get().leaveDays).toBe(26);
  });
});

describe("Wypłaty brutto w Yjs (B5)", () => {
  it("kwota miesiąca przechodzi do drugiego urządzenia, 0 ją usuwa", () => {
    const { a, b, sync } = pair();
    a.setPaidGross("2026-10", 6740.004);
    sync();
    expect(b.get().paidGross).toEqual({ "2026-10": 6740 });
    a.setPaidGross("2026-10", 0);
    sync();
    expect(b.get().paidGross).toEqual({});
  });

  it("przywrócenie kopii wstawia kwoty z pliku i usuwa miesiące, których w nim nie ma", () => {
    const s = createYShifts(new Y.Doc());
    s.setPaidGross("2026-09", 5000);
    s.setPaidGross("2026-10", 1);
    s.replaceAll(migrate({ paidGross: { "2026-10": 6740 }, alarmBeforeMin: 45 }));
    expect(s.get().paidGross).toEqual({ "2026-10": 6740 });
    expect(s.get().alarmBeforeMin).toBe(45);
  });

  it("scalanie dokłada brakujące kwoty i alarm, a wartości z urządzenia zostawia", () => {
    const old = migrate({ paidGross: { "2026-09": 5000, "2026-10": 6740 }, alarmBeforeMin: 45 });
    const fresh = createYShifts(new Y.Doc());
    fresh.mergeIn(old);
    expect(fresh.get().paidGross).toEqual({ "2026-09": 5000, "2026-10": 6740 });
    expect(fresh.get().alarmBeforeMin).toBe(45);

    const used = createYShifts(new Y.Doc());
    used.setPaidGross("2026-10", 7000);
    used.setMeta("alarmBeforeMin", 0);
    used.mergeIn(old);
    expect(used.get().paidGross).toEqual({ "2026-09": 5000, "2026-10": 7000 });
    expect(used.get().alarmBeforeMin).toBe(0);
  });
});

describe("złe wpisy od peera (Plan-nowy 1.9)", () => {
  it("null i zła kolejność w mapach rodzajów i cykli nie wywracają Grafiku", () => {
    const doc = new Y.Doc();
    const s = createYShifts(doc);
    s.saveShiftType({ ...TEST_SHIFT_TYPES[0], name: "Ranna" });
    s.savePattern({ id: "p1", name: "Cykl", steps: ["d"] } as never);
    doc.transact(() => {
      doc.getMap("shiftTypes").set("zly", null);
      doc.getMap("shiftTypes").set("napis", "śmieć");
      doc.getMap("shiftTypes").set("zlaKolejnosc", { ...TEST_SHIFT_TYPES[1], id: "zlaKolejnosc", order: "x" });
      doc.getMap("shiftPatterns").set("zly", null);
      doc.getMap("shiftDays").set("2026-11-03", null);
      doc.getMap("shiftBonuses").set("zly", null);
    }, "peer");
    expect(() => s.get()).not.toThrow();
    expect(s.get().types.some((t) => t.name === "Ranna")).toBe(true);
    expect(() => s.saveShiftType({ ...TEST_SHIFT_TYPES[2], id: "nowy" })).not.toThrow();
    expect(() => s.savePattern({ id: "p2", name: "Drugi", steps: ["d"] } as never)).not.toThrow();
    expect(s.get().types.some((t) => t.id === "nowy")).toBe(true);
  });
});
