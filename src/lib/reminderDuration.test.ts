import { describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/types/note";
import { createYjsStore } from "./yjsStore";
import { buildIcs } from "./icsExport";
import { parseIcs } from "./icsImport";
import { noteSchema } from "./noteSchema";
import { doneReminderUpdate, reminderFields, snoozeReminderUpdate } from "./reminderActions";
import { clockRange, durationLabel, durationOf, isDurationMinutes } from "./reminderDuration";
import { expandOccurrences } from "./reminderOccurrences";
import { reminderWriters } from "./reminderWriters";
import { termConflict } from "./termConflict";
import type { DayShiftType, ShiftType } from "@/lib/shifts/model";

const at = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime();
const NOW = at(1, 12);
const note = (over: Partial<Note> = {}): Note => ({
  id: "n1", title: "Odbiór", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: at(5, 10), reminderDuration: 90, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0, ...over,
});

function storeWith(n: Note) {
  const store = createYjsStore(`dur-${crypto.randomUUID()}`);
  store.upsertNote(n);
  return { store, y: () => store.doc.getMap("notes").get("n1") as Map<string, unknown>, read: () => store.projectNotes().find((x) => x.id === "n1")! };
}

describe("czas trwania terminu", () => {
  it("odrzuca wartości spoza zakresu, a przy „cały dzień” i bez terminu nic nie znaczy", () => {
    for (const bad of [0, -5, 1.5, 1440, Number.NaN, "60", null, undefined]) expect(isDurationMinutes(bad)).toBe(false);
    expect(durationOf(note())).toBe(90);
    expect(durationOf(note({ reminderAllDay: true }))).toBeUndefined();
    expect(durationOf(note({ reminder: null }))).toBeUndefined();
    expect(durationOf(note({ reminderDuration: 9999 }))).toBeUndefined();
  });

  it("opis: zakres godzin, także przez północ, i długość słowami", () => {
    expect(clockRange(at(5, 10), 90)).toBe("10:00–11:30");
    expect(clockRange(at(5, 23), 120)).toBe("23:00–01:00");
    expect(clockRange(at(5, 10))).toBe("10:00");
    expect([30, 60, 90].map(durationLabel)).toEqual(["30 min", "1 h", "1 h 30 min"]);
  });

  it("zepsuta wartość w dokumencie nie wychodzi do aplikacji, a kopia jej nie wpuszcza", () => {
    const { y, read } = storeWith(note());
    expect(read().reminderDuration).toBe(90);
    y().set("reminderDuration", 50_000);
    expect(read().reminderDuration).toBeUndefined();
    expect(noteSchema.parse(JSON.parse(JSON.stringify(note()))).reminderDuration).toBe(90);
    expect(noteSchema.parse(JSON.parse(JSON.stringify(note({ reminderDuration: -1 })))).reminderDuration).toBeUndefined();
  });

  it("notatka bez czasu trwania nie dostaje klucza w dokumencie", () => {
    const { store, y } = storeWith(note({ reminderDuration: undefined }));
    store.patchNote("n1", { reminder: at(6, 10) });
    expect(y().has("reminderDuration")).toBe(false);
  });

  it("starsza wersja przepisuje cały `reminderSpec` i nie gubi czasu trwania", () => {
    const { y, read } = storeWith(note());
    y().set("reminder", at(7, 12));
    y().set("reminderSpec", { reminder: at(7, 12) });
    expect(read()).toMatchObject({ reminder: at(7, 12), reminderDuration: 90 });
  });

  it("zostaje przy przesunięciu i odłożeniu, znika z terminem, a „Cofnij” go oddaje", () => {
    const { store, read } = storeWith(note());
    store.patchNote("n1", snoozeReminderUpdate(read(), "tomorrow9", at(5, 10)).patch);
    expect(read().reminderDuration).toBe(90);
    const before = reminderFields(read());
    store.patchNote("n1", doneReminderUpdate(read(), at(9, 10)).patch);
    expect(read()).toMatchObject({ reminder: null });
    expect(read().reminderDuration).toBeUndefined();
    store.patchNote("n1", before);
    expect(read().reminderDuration).toBe(90);
  });

  it("zapis z Kalendarza: brak zostawia, null zdejmuje, liczba ustawia", () => {
    const updateNote = vi.fn();
    const w = reminderWriters(() => "n1", updateNote, "default");
    w.createReminderNote("X", 1000, "none", false, undefined, null, 30);
    expect(updateNote.mock.lastCall?.[1]).toHaveProperty("reminderDuration", 30);
    w.setReminder("n1", 1000, "none");
    expect(updateNote.mock.lastCall?.[1]).not.toHaveProperty("reminderDuration");
    w.attachReminder("n1", 1000, "none", false, undefined, undefined, null, null);
    expect(updateNote.mock.lastCall?.[1]).toHaveProperty("reminderDuration", undefined);
  });

  it("każde wystąpienie serii trwa tyle samo", () => {
    const occ = expandOccurrences([note({ reminderRepeat: "daily" })], at(5, 0), at(7, 23));
    expect(occ.map((o) => o.duration)).toEqual([90, 90, 90]);
  });
});

describe("czas trwania w .ics", () => {
  const roundTrip = (n: Note) => parseIcs(buildIcs([n], NOW), NOW).events[0];
  const event = (...lines: string[]) => parseIcs(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "DTSTART:20261005T100000", "SUMMARY:X", ...lines, "END:VEVENT", "END:VCALENDAR"].join("\r\n"), NOW).events[0];

  it("wraca z własnego pliku, także 15 minut; zastępcze 15 minut nie staje się czasem trwania", () => {
    expect(buildIcs([note()], NOW)).toContain("DTEND:20261005T113000\r\n");
    expect(roundTrip(note()).duration).toBe(90);
    expect(roundTrip(note({ reminderDuration: 15 })).duration).toBe(15);
    expect(roundTrip(note({ reminderDuration: undefined })).duration).toBeUndefined();
    expect(roundTrip(note({ reminderAllDay: true })).duration).toBeUndefined();
  });

  it("cudzy plik: DTEND albo DURATION, a doba i dłużej to sam początek", () => {
    expect(event("DTEND:20261005T101500").duration).toBe(15);
    expect(event("DURATION:PT1H30M").duration).toBe(90);
    expect(event("DURATION:P1DT2H").duration).toBeUndefined();
    expect(event("DTEND:20261007T100000").duration).toBeUndefined();
    expect(event("DTEND:20261005T090000").duration).toBeUndefined();
    expect(event("DURATION:bzdura").duration).toBeUndefined();
  });
});

describe("termConflict — termin a zmiana z Grafiku", () => {
  const shift = { id: "s", name: "Rano", short: "R", color: "#123456", start: "08:00", end: "16:00", breakMin: 0 } as ShiftType;
  const only = (day: string) => (key: string) => (key === day ? shift : undefined);

  it("bez czasu trwania liczy się sam początek", () => {
    expect(termConflict(at(5, 7), undefined, only("2026-10-05"))).toBeNull();
    expect(termConflict(at(5, 9), undefined, only("2026-10-05"))).toMatchObject({ ringsAtWork: true, end: new Date(at(5, 16)) });
  });

  it("termin sprzed zmiany, który na nią zachodzi; styk godzin to nie kolizja", () => {
    expect(termConflict(at(5, 7), 90, only("2026-10-05"))).toMatchObject({ ringsAtWork: false, end: new Date(at(5, 16)) });
    expect(termConflict(at(5, 7), 60, only("2026-10-05"))).toBeNull();
    expect(termConflict(at(5, 16), 60, only("2026-10-05"))).toBeNull();
  });

  it("termin przez północ zahacza o zmianę następnego dnia", () => {
    expect(termConflict(at(4, 23), 600, only("2026-10-05"))).toMatchObject({ ringsAtWork: false, end: new Date(at(5, 16)) });
  });
});

describe("termConflict — nocka z wczoraj i druga zmiana dnia", () => {
  const night = { id: "n", name: "Nocka", short: "N", color: "#000", kind: "work" as const, start: "22:00", end: "06:00", breakMin: 0 };
  const late = { ...night, id: "p", name: "Popołudnie", start: "16:00", end: "20:00" };
  const early = { ...night, id: "r", name: "Rano", start: "06:00", end: "10:00" };
  const days: Record<string, DayShiftType> = { "2026-03-02": night, "2026-03-04": { ...early, second: late } };
  const of = (key: string) => days[key];

  it("3:00 po nocce zaczętej poprzedniego dnia dzwoni w pracy", () => {
    expect(termConflict(new Date(2026, 2, 3, 3, 0).getTime(), undefined, of)).toMatchObject({ ringsAtWork: true, shift: { id: "n" } });
    expect(termConflict(new Date(2026, 2, 3, 7, 0).getTime(), undefined, of)).toBeNull();
  });

  it("druga zmiana dnia też jest sprawdzana", () => {
    expect(termConflict(new Date(2026, 2, 4, 17, 0).getTime(), undefined, of)).toMatchObject({ shift: { id: "p" } });
  });
});
