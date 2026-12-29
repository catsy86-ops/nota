import { describe, expect, it, vi } from "vitest";
import { ICS_CONTENT_MAX, ICS_EVENTS_MAX, ICS_TITLE_MAX, importIcsFiles, parseIcs } from "./icsImport";
import { yjsStore } from "./yjsStore";

const NOW = new Date(2026, 9, 14, 12, 0).getTime();
const ics = (...events: string[]) => ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR"].join("\r\n");
const event = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

describe("parseIcs (import przypomnień, QoL)", () => {
  it("lokalny DTSTART staje się terminem o tej samej godzinie ściennej", () => {
    const r = parseIcs(ics(event("DTSTART:20261015T093000", "SUMMARY:Dentysta")), NOW);
    expect(r.events).toEqual([{ title: "Dentysta", content: "", reminder: new Date(2026, 9, 15, 9, 30).getTime(), repeat: "none", rule: { kind: "none" }, allDay: false }]);
  });

  it("UTC (Z) przelicza się na czas lokalny", () => {
    const r = parseIcs(ics(event("DTSTART:20261015T080000Z", "SUMMARY:Spotkanie")), NOW);
    expect(r.events[0].reminder).toBe(Date.UTC(2026, 9, 15, 8, 0, 0));
  });

  it("dzień całodniowy (VALUE=DATE) to 9:00 i allDay", () => {
    const r = parseIcs(ics(event("DTSTART;VALUE=DATE:20261020", "SUMMARY:Rachunek")), NOW);
    expect(r.events[0]).toMatchObject({ allDay: true, reminder: new Date(2026, 9, 20, 9, 0).getTime() });
  });

  it("RRULE FREQ=WEEKLY daje powtarzanie tygodniowe, a nieobsługiwana częstotliwość — brak powtarzania", () => {
    const r = parseIcs(ics(event("DTSTART:20261020T100000", "SUMMARY:Sprzątanie", "RRULE:FREQ=WEEKLY;BYDAY=TU"), event("DTSTART:20261020T110000", "SUMMARY:Co godzinę", "RRULE:FREQ=HOURLY")), NOW);
    expect(r.events.map((e) => e.repeat)).toEqual(["weekly", "none"]);
  });

  it("opis alarmu nie zastępuje opisu wydarzenia", () => {
    const r = parseIcs(ics(event("DTSTART:20261020T100000", "SUMMARY:Przegląd kotła", "DESCRIPTION:Klucz u sąsiada", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Za godzinę", "END:VALARM", "RRULE:FREQ=WEEKLY")), NOW);
    expect(r.events[0]).toMatchObject({ content: "Klucz u sąsiada", repeat: "weekly" });
  });

  it("terminy w przeszłości i bez DTSTART są pomijane", () => {
    const r = parseIcs(ics(event("DTSTART:20261001T090000", "SUMMARY:Stare"), event("SUMMARY:Bez daty")), NOW);
    expect(r.events).toEqual([]);
    expect(r.skipped).toBe(1);
  });

  it("zawinięte linie i ucieczki tekstu są odczytywane", () => {
    const r = parseIcs(ics(event("DTSTART:20261015T090000", "SUMMARY:Materiał\\, cement", "  i piasek", "DESCRIPTION:Linia 1\\nLinia 2")), NOW);
    expect(r.events[0].title).toBe("Materiał, cement i piasek");
    expect(r.events[0].content).toBe("Linia 1\nLinia 2");
  });

  it("bez tytułu dostaje nazwę zastępczą", () => {
    const r = parseIcs(ics(event("DTSTART:20261015T090000")), NOW);
    expect(r.events[0].title).toBe("Przypomnienie z kalendarza");
  });
});

describe("parseIcs: limity (S14)", () => {
  it("ponad limit zdarzeń reszta liczy się jako pominięta", () => {
    const many = Array.from({ length: ICS_EVENTS_MAX + 50 }, (_, i) => event("DTSTART:20261015T093000", `SUMMARY:Z${i}`));
    const r = parseIcs(ics(...many), NOW);
    expect(r.events).toHaveLength(ICS_EVENTS_MAX);
    expect(r.skipped).toBe(50);
  });

  it("tytuł i opis są przycinane", () => {
    const r = parseIcs(ics(event("DTSTART:20261015T093000", `SUMMARY:${"t".repeat(ICS_TITLE_MAX + 500)}`, `DESCRIPTION:${"d".repeat(ICS_CONTENT_MAX + 500)}`)), NOW);
    expect(r.events[0].title).toHaveLength(ICS_TITLE_MAX);
    expect(r.events[0].content).toHaveLength(ICS_CONTENT_MAX);
  });
});

describe("import .ics: co 2 tygodnie i co rok", () => {
  const start = "DTSTART:20261020T100000";
  const repeatOf = (rrule: string) => parseIcs(ics(event(start, "SUMMARY:X", `RRULE:${rrule}`)), NOW).events[0].repeat;

  it.each([
    ["FREQ=WEEKLY;INTERVAL=2", "biweekly"],
    ["INTERVAL=2;BYDAY=TU;FREQ=WEEKLY", "biweekly"],
    ["FREQ=WEEKLY;INTERVAL=1", "weekly"],
    ["FREQ=YEARLY", "yearly"],
    ["FREQ=YEARLY;BYMONTH=10;BYMONTHDAY=20", "yearly"],
    ["FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1", "yearly"],
    ["FREQ=YEARLY;INTERVAL=2", "none"],
    ["FREQ=YEARLY;BYMONTH=11;BYDAY=4TH", "none"],
    ["FREQ=MONTHLY", "monthly"],
  ])("%s → %s", (rrule, repeat) => {
    expect(repeatOf(rrule)).toBe(repeat);
  });

  it("notatka dostaje regułę i zapasowy rodzaj dla starszych wersji", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const upsert = vi.spyOn(yjsStore, "upsertNote").mockImplementation(() => undefined);
    try {
      const text = ics(
        event(start, "SUMMARY:Śmieci", "RRULE:FREQ=WEEKLY;INTERVAL=2"),
        event(start, "SUMMARY:Urodziny", "RRULE:FREQ=YEARLY"),
        event(start, "SUMMARY:Sprzątanie", "RRULE:FREQ=WEEKLY"),
      );
      // jsdom nie ma `File.text()`.
      const file = Object.assign(new File([text], "a.ics"), { text: () => Promise.resolve(text) });
      expect(await importIcsFiles([file], [])).toEqual({ created: 3, skipped: 0 });
      const saved = upsert.mock.calls.map(([n]) => [n.reminderRepeat, n.reminderRule]);
      expect(saved).toEqual([["weekly", { kind: "biweekly" }], ["monthly", { kind: "yearly" }], ["weekly", undefined]]);
    } finally {
      upsert.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("import .ics: dni tygodnia, odstępy i koniec serii (przegląd 29.12, T6)", () => {
  // 20.10.2026 to wtorek.
  const one = (rrule: string, start = "DTSTART:20261020T100000") => parseIcs(ics(event(start, "SUMMARY:X", `RRULE:${rrule}`)), NOW).events[0];
  it.each([
    ["FREQ=WEEKLY;BYDAY=MO,WE,FR", { kind: "weekdays", days: [1, 3, 5] }],
    ["FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", { kind: "workdays" }],
    ["FREQ=DAILY;INTERVAL=3", { kind: "every", every: 3 }],
    ["FREQ=WEEKLY;INTERVAL=3", { kind: "every", every: 21 }],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE", { kind: "none" }],
    ["FREQ=MONTHLY;BYDAY=2TU", { kind: "nthWeekday", days: [2], nth: 2 }],
    ["FREQ=MONTHLY;INTERVAL=3", { kind: "none" }],
  ])("%s", (rrule, rule) => { expect(one(rrule).rule).toEqual(rule); });

  it("koniec serii z UNTIL i z COUNT", () => {
    const last = new Date(2026, 9, 22, 23, 59, 59, 999).getTime();
    expect(one("FREQ=DAILY;UNTIL=20261022").until).toBe(last);
    expect(one("FREQ=DAILY;COUNT=3").until).toBe(last);
  });

  it("trwająca seria zaczęta dawniej wchodzi od najbliższego terminu, a skończona nie", () => {
    const ev = one("FREQ=WEEKLY", "DTSTART:20260106T100000");
    expect(ev.reminder).toBeGreaterThanOrEqual(NOW);
    expect(new Date(ev.reminder).getDay()).toBe(2);
    expect(one("FREQ=WEEKLY;COUNT=2", "DTSTART:20260106T100000")).toBeUndefined();
  });
});
