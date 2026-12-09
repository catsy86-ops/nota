import { describe, expect, it } from "vitest";
import { CHANNEL_OTHER, CHANNEL_URGENT, planNative } from "./nativePlan";
import type { PushItem } from "@/lib/push/schedule";

// C6 planu powiadomień: plan alarmów APK — numery, różnica z systemem, przyciski, kanały, strażnik.
const NOW = new Date(2026, 11, 9, 12, 0).getTime();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const item = (key: string, at: number, extra: Partial<PushItem> = {}): PushItem => ({ key, at, title: key, body: "", url: "/", ...extra });

describe("planNative — numery i różnica", () => {
  it("ten sam zestaw daje te same numery i skróty niezależnie od kolejności", () => {
    const a = [item("n:a:1", NOW + HOUR), item("n:b:1", NOW + 2 * HOUR)];
    const one = planNative(a, [], NOW).schedule;
    const two = planNative([...a].reverse(), [], NOW).schedule;
    expect(one.map((x) => [x.key, x.id, x.hash])).toEqual(two.map((x) => [x.key, x.id, x.hash]));
    expect(new Set(one.map((x) => x.id)).size).toBe(2);
    for (const x of one) expect(x.id).toBeGreaterThan(0);
  });

  it("alarm zapisany w systemie z tym samym skrótem zostaje; zmieniony i zbędny są kasowane", () => {
    const first = planNative([item("n:a:1", NOW + HOUR), item("n:b:1", NOW + 2 * HOUR)], [], NOW).schedule;
    const pending = first.map((x) => ({ id: x.id, hash: x.hash }));
    const next = planNative([item("n:a:1", NOW + HOUR), item("n:c:1", NOW + 3 * HOUR)], pending, NOW);
    const b = first.find((x) => x.key === "n:b:1")!;
    expect(next.cancel).toEqual([b.id]);
    expect(next.schedule.map((x) => x.key)).toEqual(["n:c:1"]);

    const retitled = planNative([item("n:a:1", NOW + HOUR, { title: "Nowy tytuł" })], [pending[0]], NOW);
    expect(retitled.cancel).toEqual([pending[0].id]);
    expect(retitled.schedule).toHaveLength(1);
  });

  it("podwójny wpis tego samego numeru w systemie kasuje się raz; duplikat klucza planuje się raz", () => {
    const [a] = planNative([item("n:a:1", NOW + HOUR)], [], NOW).schedule;
    const res = planNative([item("n:a:1", NOW + HOUR), item("n:a:1", NOW + HOUR)], [{ id: a.id, hash: a.hash }, { id: a.id, hash: a.hash }], NOW);
    expect(res.schedule).toEqual([]);
    expect(res.cancel).toEqual([a.id]);
  });

  it("terminy z przeszłości i z tej chwili są pomijane", () => {
    const { schedule } = planNative([item("n:old:1", NOW - HOUR), item("n:now:1", NOW), item("n:new:1", NOW + HOUR)], [], NOW);
    expect(schedule.map((x) => x.key)).toEqual(["n:new:1"]);
  });
});

describe("planNative — przyciski i kanały", () => {
  it("notatka z odłożeniem, seria bez, koniec zmiany, podsumowanie poranne, reszta bez przycisków", () => {
    const { schedule } = planNative([
      item("n:note1:1", NOW + HOUR, { snooze: true }),
      item("n:note2:1", NOW + HOUR + 1),
      item("s:2026-12-10", NOW + 2 * HOUR),
      item("m:2026-12-10", NOW + 3 * HOUR),
      item("v:c1:2026-12-10", NOW + 4 * HOUR),
    ], [], NOW);
    const by = new Map(schedule.map((x) => [x.key, x]));
    expect(by.get("n:note1:1")).toMatchObject({ actions: "note-snooze", noteId: "note1" });
    expect(by.get("n:note2:1")).toMatchObject({ actions: "note", noteId: "note2" });
    expect(by.get("s:2026-12-10")).toMatchObject({ actions: "shift-end", shiftDay: "2026-12-10" });
    expect(by.get("m:2026-12-10")?.actions).toBe("capture");
    expect(by.get("v:c1:2026-12-10")?.actions).toBeUndefined();
  });

  it("kanał z kategorii; klucz spoza kategorii — „inne”; pilny na budzik tylko przy włączonej opcji", () => {
    const items = [item("n:a:1", NOW + HOUR, { urgent: true }), item("zz:x", NOW + 2 * HOUR)];
    const off = new Map(planNative(items, [], NOW).schedule.map((x) => [x.key, x.channel]));
    expect(off.get("n:a:1")).toBe("notki-notatki");
    expect(off.get("zz:x")).toBe(CHANNEL_OTHER);
    const on = new Map(planNative(items, [], NOW, undefined, undefined, true).schedule.map((x) => [x.key, x.channel]));
    expect(on.get("n:a:1")).toBe(CHANNEL_URGENT);
    expect(on.get("zz:x")).toBe(CHANNEL_OTHER);
  });
});

describe("planNative — strażnik horyzontu (serie)", () => {
  it("bez terminów przy końcu horyzontu strażnika nie ma", () => {
    expect(planNative([item("n:a:1", NOW + DAY)], [], NOW).schedule.some((x) => x.key === "sentinel")).toBe(false);
  });

  it("seria dochodząca do końca 60 dni dostaje strażnika dobę przed końcem, o pełnej godzinie, stałego w kolejnych przebiegach", () => {
    const daily = Array.from({ length: 60 }, (_, i) => item(`n:d:${i}`, NOW + (i + 1) * DAY - HOUR));
    const plan = planNative(daily, [], NOW).schedule;
    const s = plan.find((x) => x.key === "sentinel")!;
    expect(s).toBeDefined();
    expect(s.at % HOUR).toBe(0);
    expect(s.at).toBeLessThanOrEqual(NOW + 59 * DAY);
    const again = planNative(daily, plan.map((x) => ({ id: x.id, hash: x.hash })), NOW + 60_000);
    expect(again.schedule).toEqual([]);
    expect(again.cancel).toEqual([]);
  });
});
