import { describe, it, expect } from "vitest";
import { buildIcs, escapeText, exportableReminders, foldLine, formatLocal } from "./icsExport";
import { parseIcs } from "./icsImport";
import type { Note } from "@/lib/types/note";

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: "n1", title: "Dentysta", content: "", color: "default", pinned: false, archived: false,
    trashed: false, trashedAt: null, labels: [], reminder: new Date(2026, 9, 5, 9, 30).getTime(),
    priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0,
    ...overrides,
  };
}

const NOW = new Date(2026, 8, 27, 12, 0).getTime();

describe("buildIcs", () => {
  it("jednorazowy termin: czas lokalny, UID notatki, alarm w chwili terminu, CRLF", () => {
    const ics = buildIcs([note()], NOW);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:n1@notatnik\r\n");
    expect(ics).toContain("DTSTART:20261005T093000\r\n");
    expect(ics).toContain("DTEND:20261005T094500\r\n");
    expect(ics).toContain("SUMMARY:Dentysta\r\n");
    expect(ics).toContain("TRIGGER:PT0M\r\n");
    expect(ics).not.toContain("RRULE");
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it.each([
    ["daily", "RRULE:FREQ=DAILY"],
    ["weekly", "RRULE:FREQ=WEEKLY"],
    ["monthly", "RRULE:FREQ=MONTHLY"],
  ] as const)("seria %s → %s", (repeat, rule) => {
    expect(buildIcs([note({ reminderRepeat: repeat })], NOW)).toContain(`${rule}\r\n`);
  });

  it.each([
    [{ kind: "workdays" as const }, "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
    [{ kind: "biweekly" as const }, "RRULE:FREQ=WEEKLY;INTERVAL=2"],
    [{ kind: "yearly" as const }, "RRULE:FREQ=YEARLY"],
    [{ kind: "weekdays" as const, days: [1, 3] }, "RRULE:FREQ=WEEKLY;BYDAY=MO,WE"],
    [{ kind: "every" as const, every: 3 }, "RRULE:FREQ=DAILY;INTERVAL=3"],
  ])("reguła %j → %s", (reminderRule, rule) => {
    expect(buildIcs([note({ reminderRepeat: "daily", reminderRule })], NOW)).toContain(`${rule}\r\n`);
  });

  it("seria „co rok” od 29 lutego → 28 lub 29 lutego (nie 1 marca), od innych dat zwykły YEARLY (1.13)", () => {
    const feb29 = new Date(2028, 1, 29, 9, 0).getTime();
    expect(buildIcs([note({ reminder: feb29, reminderRepeat: "daily", reminderRule: { kind: "yearly" } })], NOW))
      .toContain("RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1\r\n");
    // Termin przesunięty na 28.02 w roku bez 29., seria nadal „29 lutego” (`reminderDay`).
    const feb28 = new Date(2027, 1, 28, 9, 0).getTime();
    expect(buildIcs([note({ reminder: feb28, reminderRepeat: "daily", reminderRule: { kind: "yearly" }, reminderDay: 29 })], NOW))
      .toContain("RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1\r\n");
    const mar29 = new Date(2028, 2, 29, 9, 0).getTime();
    expect(buildIcs([note({ reminder: mar29, reminderRepeat: "daily", reminderRule: { kind: "yearly" } })], NOW)).toContain("RRULE:FREQ=YEARLY\r\n");
  });
  it("seria miesięczna od 29.–31. → ostatni dostępny dzień, jak w aplikacji", () => {
    const jan31 = new Date(2026, 0, 31, 9, 0).getTime();
    expect(buildIcs([note({ reminder: jan31, reminderRepeat: "monthly" })], NOW))
      .toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1\r\n");
    const feb28 = new Date(2026, 1, 28, 9, 0).getTime();
    expect(buildIcs([note({ reminder: feb28, reminderRepeat: "monthly", reminderDay: 30 })], NOW))
      .toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1\r\n");
    expect(buildIcs([note({ reminder: feb28, reminderRepeat: "monthly" })], NOW)).toContain("RRULE:FREQ=MONTHLY\r\n");
  });

  it("godzina ścienna przetrwa zmianę czasu (czas pływający, bez Z)", () => {
    // 29 marca 2026 w Polsce zmiana na czas letni — 9:00 zostaje 9:00.
    expect(formatLocal(new Date(2026, 2, 30, 9, 0).getTime())).toBe("20260330T090000");
    expect(buildIcs([note({ reminder: new Date(2026, 2, 30, 9, 0).getTime() })], NOW)).not.toMatch(/DTSTART:\d+T\d+Z/);
  });

  it("treść trafia do opisu z ucieczką znaków specjalnych", () => {
    const ics = buildIcs([note({ content: "a, b; c\\d\nnowa linia" })], NOW);
    expect(ics).toContain("DESCRIPTION:a\\, b\\; c\\\\d\\nnowa linia");
  });

  it("notatka prywatna: ani tytuł, ani treść nie trafiają do pliku (K0.1)", () => {
    const ics = buildIcs([note({ locked: true, title: "Tajne", content: "PIN to 1234" })], NOW);
    expect(ics).not.toContain("Tajne");
    expect(ics).not.toContain("PIN to 1234");
    expect(ics).not.toContain("DESCRIPTION:PIN");
    expect(ics).toContain("SUMMARY:Przypomnienie z notatki prywatnej\r\n");
  });

  it("bez tytułu bierze pierwszą linię treści", () => {
    expect(buildIcs([note({ title: " ", content: "Kupić mleko\nreszta" })], NOW)).toContain("SUMMARY:Kupić mleko\r\n");
  });
});

describe("foldLine / escapeText", () => {
  it("zawija po 75 bajtach, nie tnąc polskich znaków", () => {
    const folded = foldLine("SUMMARY:" + "ż".repeat(60));
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe("SUMMARY:" + "ż".repeat(60));
  });

  it("krótka linia bez zmian", () => {
    expect(foldLine("VERSION:2.0")).toBe("VERSION:2.0");
    expect(escapeText("zwykły tekst")).toBe("zwykły tekst");
  });
});

describe("exportableReminders", () => {
  it("bierze przyszłe terminy i serie, pomija przeszłe jednorazowe, kosz i brak terminu", () => {
    const past = new Date(2026, 0, 1).getTime();
    const ids = exportableReminders([
      note({ id: "future" }),
      note({ id: "past", reminder: past }),
      note({ id: "past-series", reminder: past, reminderRepeat: "weekly" }),
      note({ id: "trash", trashed: true }),
      note({ id: "none", reminder: null }),
    ], NOW).map((n) => n.id);
    expect(ids).toEqual(["future", "past-series"]);
  });
});

describe("koniec serii w .ics", () => {
  it("RRULE dostaje UNTIL tego samego typu co DTSTART (lokalny, bez Z)", () => {
    const until = new Date(Date.UTC(2026, 11, 31, 22, 59, 59)).getTime();
    // Strefa testów to Europe/Warsaw: 22:59:59 UTC to 23:59:59 lokalnie, bez „Z”.
    expect(buildIcs([note({ reminderRepeat: "weekly", reminderRepeatUntil: until })], NOW)).toContain("RRULE:FREQ=WEEKLY;UNTIL=20261231T235900\r\n");
  });
});

describe("terminy całodniowe i odłożone serie (K1.2, K1.3)", () => {
  it("cały dzień: DTSTART jako data, alarm o 9:00 z czasem", () => {
    const ics = buildIcs([note({ reminder: new Date(2026, 9, 5, 9, 0).getTime(), reminderAllDay: true })], NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261005\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20261006\r\n");
    expect(ics).toContain("TRIGGER;VALUE=DATE-TIME:20261005T090000\r\n");
    expect(ics).not.toContain("DTSTART:");
  });

  it("cały dzień z serią: UNTIL jako data, nie czas", () => {
    const until = new Date(2026, 11, 31, 9, 0).getTime();
    const ics = buildIcs([note({ reminder: new Date(2026, 9, 5, 9, 0).getTime(), reminderAllDay: true, reminderRepeat: "weekly", reminderRepeatUntil: until })], NOW);
    expect(ics).toContain("RRULE:FREQ=WEEKLY;UNTIL=20261231\r\n");
    // Alarm liczony od północy każdego wystąpienia, nie przypięty do pierwszej daty (przegląd 29.12, T9).
    expect(ics).toContain("TRIGGER:PT540M\r\n");
  });

  it("odłożone wystąpienie: seria od swojego terminu, to jedno wystąpienie z RECURRENCE-ID", () => {
    const base = new Date(2026, 9, 5, 9, 0).getTime();
    const snoozed = new Date(2026, 9, 5, 11, 30).getTime();
    const ics = buildIcs([note({ reminder: snoozed, reminderBase: base, reminderRepeat: "weekly" })], NOW);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART:20261005T090000\r\n");
    expect(ics).toContain("RECURRENCE-ID:20261005T090000\r\n");
    expect(ics).toContain("DTSTART:20261005T113000\r\n");
  });

  it("seria, która się skończyła przed teraz, nie jest eksportowana", () => {
    const ended = note({ id: "ended", reminder: new Date(2026, 0, 1, 9, 0).getTime(), reminderRepeat: "weekly", reminderRepeatUntil: new Date(2026, 0, 31).getTime() });
    expect(exportableReminders([ended], NOW)).toEqual([]);
  });

  it("cały dzień wraca z importu jako termin 9:00 (icsImport)", () => {
    const at = new Date(2026, 9, 5, 9, 0).getTime();
    const { events } = parseIcs(buildIcs([note({ reminder: at, reminderAllDay: true })], NOW), NOW);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ reminder: at, allDay: true });
  });
});
