import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { hourlyRateIn, migrate, type ShiftData } from "./model";
import { monthSummary } from "./summary";
import { createYShifts } from "./yShifts";

const TYPE = { id: "t", name: "Dzień", short: "D", start: "06:00", end: "14:00", color: "#111111", breakMin: 0, kind: "work" };
const data = (over: Partial<ShiftData>): ShiftData => migrate({ version: 2, types: [TYPE], days: { "2026-10-05": { type: "t" }, "2026-11-05": { type: "t" }, "2026-12-03": { type: "t" } }, hourlyRate: 40, ...over });
const pay = (d: ShiftData, month: number) => monthSummary(d, 2026, month).earnings;

describe("stawka od wybranego miesiąca (T2)", () => {
  it("miesiąc bierze najbliższą stawkę, która wtedy obowiązywała", () => {
    const d = data({ rateUntil: { "2026-10": 25, "2026-11": 30 } });
    expect(["2025-01", "2026-10", "2026-11", "2026-12"].map((m) => hourlyRateIn(d, m))).toEqual([25, 25, 30, 40]);
    expect([pay(d, 9), pay(d, 10), pay(d, 11)]).toEqual([200, 240, 320]);
  });

  it("bez poprzednich stawek wszystko liczy się jak dotąd; śmieci odpadają", () => {
    expect([pay(data({}), 9), pay(data({}), 11)]).toEqual([320, 320]);
    expect(data({ rateUntil: { "2026-13": 5, "2026-10": -1, x: 3 } }).rateUntil).toBeUndefined();
  });

  it("dodatek za nadgodziny liczy się ze stawki swojego miesiąca", () => {
    const long = { types: [{ ...TYPE, end: "16:00" }] } as unknown as Partial<ShiftData>;
    expect(pay(data({ ...long, rateUntil: { "2026-11": 20 } }), 10)).toBe(220);
    expect(pay(data(long), 10)).toBe(440);
  });

  const phone = () => {
    const doc = new Y.Doc();
    const y = createYShifts(doc);
    y.mergeIn(data({ hourlyRate: 30 }));
    return { doc, y };
  };

  it("zmiana stawki zapamiętuje poprzednią raz, mimo zapisu przy każdym znaku", () => {
    const { y } = phone();
    for (const v of [3, 0, 4, 45]) y.changeRate(v, "2026-12");
    expect(y.get()).toMatchObject({ hourlyRate: 45, rateUntil: { "2026-11": 30 } });
    y.changeRate(46, "2026-12");
    expect(y.get().rateUntil).toEqual({ "2026-11": 30 });
    y.changeRate(50, "2027-01");
    expect(y.get().rateUntil).toEqual({ "2026-11": 30, "2026-12": 46 });
    y.changeRate(46, "2027-01");
    expect(y.get()).toMatchObject({ hourlyRate: 46, rateUntil: { "2026-11": 30 } });
  });

  it("kopia nie dokłada dawnych granic do grafiku z własną stawką", () => {
    const { y } = phone();
    y.changeRate(45, "2026-10");
    y.mergeIn(data({ hourlyRate: 40, rateUntil: { "2026-11": 40 } }));
    expect(y.get()).toMatchObject({ hourlyRate: 45 });
    expect(y.get().rateUntil).toBeUndefined();
  });

  it("bez wcześniejszych dni nie ma czego zostawiać", () => {
    const { y } = phone();
    y.changeRate(45, "2026-10");
    expect(y.get()).toMatchObject({ hourlyRate: 45 });
    expect(y.get().rateUntil).toBeUndefined();
  });

  it("przechodzi na drugi telefon i z kopią", () => {
    const { doc, y } = phone();
    y.changeRate(45, "2026-12");
    const other = new Y.Doc();
    const z = createYShifts(other);
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    expect(z.get().rateUntil).toEqual({ "2026-11": 30 });
    const w = createYShifts(new Y.Doc());
    w.replaceAll(migrate(JSON.parse(JSON.stringify(y.get()))));
    expect(w.get()).toMatchObject({ hourlyRate: 45, rateUntil: { "2026-11": 30 } });
    w.replaceAll(data({}));
    expect(w.get().rateUntil).toBeUndefined();
  });
});
