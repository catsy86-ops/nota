import { describe, expect, it } from "vitest";
import { appendNotifyLog, cleanNotifyLog, NOTIFY_LOG_MAX, notifyEventOf, type NotifyLogEntry } from "./history";

const e = (i: number): NotifyLogEntry => ({ at: i, src: "push", ev: "shown", title: `T${i}` });

describe("historia powiadomień (C4 planu powiadomień)", () => {
  it("najwyżej 50 wpisów, najnowsze zostają", () => {
    let list: NotifyLogEntry[] = [];
    for (let i = 0; i < 60; i++) list = appendNotifyLog(list, e(i));
    expect(list).toHaveLength(NOTIFY_LOG_MAX);
    expect(list[0].at).toBe(10);
    expect(list.at(-1)?.at).toBe(59);
  });

  it("wpisy z pamięci są czyszczone: zły kształt odpada, adres spoza aplikacji znika, tytuł przycięty", () => {
    const out = cleanNotifyLog([
      e(1),
      { at: 2, src: "push", ev: "shown", title: "x".repeat(300), url: "//zly.pl" },
      { at: 3, src: "obcy", ev: "shown", title: "a" },
      { at: "4", src: "tab", ev: "open", title: "b" },
      { at: 5, src: "alarm", ev: "tray", title: "c", url: "/notatka/n1", id: 7 },
      null,
    ]);
    expect(out.map((x) => x.at)).toEqual([1, 2, 5]);
    expect(out[1].url).toBeUndefined();
    expect(out[1].title).toHaveLength(120);
    expect(out[2]).toEqual({ at: 5, src: "alarm", ev: "tray", title: "c", url: "/notatka/n1", id: 7 });
    expect(cleanNotifyLog("zepsute")).toEqual([]);
  });

  it("akcja z przycisku powiadomienia", () => {
    expect(notifyEventOf("snooze10")).toBe("snooze");
    expect(notifyEventOf("done")).toBe("done");
    expect(notifyEventOf("shift-done")).toBe("shift-done");
    expect(notifyEventOf("")).toBe("open");
  });
});
