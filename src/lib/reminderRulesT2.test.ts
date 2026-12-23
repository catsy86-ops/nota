import { describe, it, expect } from "vitest";
import type { Note } from "@/lib/types/note";
import { buildIcs, exportableReminders } from "./icsExport";
import { noteSchema } from "./noteSchema";
import { parseRepeat } from "./parseRepeat";
import { planDueReminders } from "./reminderDue";
import { expandOccurrences } from "./reminderOccurrences";
import { changeRepeatKind, doneTarget, fallbackRepeat, getNextReminderTime, repeatUpdate, skipTarget, snoozeTarget, type RepeatRule } from "./reminderRepeat";
import { readRule } from "./reminderSpec";

const at = (y: number, m: number, d: number, h = 9, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const note = (reminder: number, rule: RepeatRule, extra: Partial<Note> = {}) =>
  ({ id: "n", title: "Filtr", content: "", reminder, ...repeatUpdate(rule), ...extra }) as Note;

const firstMon: RepeatRule = { kind: "nthWeekday", days: [1], nth: 1 };
const lastFri: RepeatRule = { kind: "nthWeekday", days: [5], nth: -1 };
const after10: RepeatRule = { kind: "afterDone", every: 10 };

describe("dzień tygodnia w miesiącu (T2)", () => {
  it("pierwszy poniedziałek i ostatni piątek, także przez koniec roku", () => {
    expect(getNextReminderTime(at(2026, 10, 5), firstMon)).toBe(at(2026, 11, 2));
    expect(getNextReminderTime(at(2026, 12, 7), firstMon)).toBe(at(2027, 1, 4));
    expect(getNextReminderTime(at(2026, 10, 30), lastFri)).toBe(at(2026, 11, 27));
    expect(getNextReminderTime(at(2026, 11, 27), lastFri)).toBe(at(2026, 12, 25));
  });

  it("z 31. dnia nie przeskakuje miesiąca, a termin sprzed właściwego dnia trafia jeszcze w ten miesiąc", () => {
    expect(getNextReminderTime(at(2027, 1, 31), firstMon)).toBe(at(2027, 2, 1));
    expect(getNextReminderTime(at(2026, 10, 1), firstMon)).toBe(at(2026, 10, 5));
  });

  it("wybór w liście bierze dzień z terminu; piąty taki dzień to „ostatni”", () => {
    expect(changeRepeatKind("nthWeekday", { kind: "none" }, new Date(2026, 9, 14))).toEqual({ kind: "nthWeekday", days: [3], nth: 2 });
    expect(changeRepeatKind("nthWeekday", { kind: "none" }, new Date(2026, 9, 30))).toEqual(lastFri);
  });

  it("starsza wersja dostaje „co miesiąc”, a zła reguła z dokumentu odpada", () => {
    expect(fallbackRepeat(lastFri)).toBe("monthly");
    expect(readRule(lastFri)).toEqual(lastFri);
    expect(readRule({ kind: "nthWeekday", days: [1], nth: 5 })).toBeUndefined();
    expect(readRule({ kind: "nthWeekday", days: [1, 2], nth: 1 })).toBeUndefined();
  });

  it(".ics: BYDAY z numerem", () => {
    expect(buildIcs([note(at(2026, 10, 30), lastFri)], at(2026, 10, 1))).toContain("RRULE:FREQ=MONTHLY;BYDAY=-1FR");
  });
});

describe("co N dni od wykonania (T2)", () => {
  it("„Gotowe” liczy od dnia wykonania i trzyma godzinę serii", () => {
    const n = note(at(2026, 10, 5, 8, 30), after10);
    expect(doneTarget(n, at(2026, 10, 9, 21))).toBe(at(2026, 10, 19, 8, 30));
    // Zrobione przed terminem — też od dziś.
    expect(doneTarget(n, at(2026, 10, 3, 7))).toBe(at(2026, 10, 13, 8, 30));
  });

  it("po odłożeniu godzina serii zostaje", () => {
    const n = note(at(2026, 10, 5, 8, 30), after10);
    const later = { ...n, ...snoozeTarget(n, at(2026, 10, 6, 18), at(2026, 10, 5, 10)) } as Note;
    expect(later.reminder).toBe(at(2026, 10, 6, 18));
    expect(doneTarget(later, at(2026, 10, 6, 19))).toBe(at(2026, 10, 16, 8, 30));
  });

  it("odpalenie nie przesuwa terminu, a Kalendarz pokazuje jeden", () => {
    const n = note(at(2026, 10, 5), after10);
    expect(planDueReminders([n], new Set(), at(2026, 10, 30))).toEqual([{ note: n, kind: "once", next: null, missed: 0 }]);
    expect(expandOccurrences([n], at(2026, 10, 1), at(2026, 12, 31))).toHaveLength(1);
  });

  it("„Pomiń” nie kończy serii, a koniec serii działa przy obu akcjach", () => {
    const n = note(at(2026, 10, 5), after10);
    expect(skipTarget(n, n.reminder!)).toBe(at(2026, 10, 15));
    const ended = { ...n, reminderRepeatUntil: at(2026, 10, 10) };
    expect(skipTarget(ended, n.reminder!)).toBeNull();
    expect(doneTarget(ended, at(2026, 10, 5, 12))).toBeNull();
  });

  it(".ics: jeden termin bez RRULE; zaległego nie eksportujemy", () => {
    const n = note(at(2026, 10, 5), after10);
    expect(buildIcs([n], at(2026, 10, 1))).not.toContain("RRULE");
    expect(exportableReminders([n], at(2026, 10, 6))).toEqual([]);
  });

  it("zła liczba dni z dokumentu odpada", () => {
    expect(readRule(after10)).toEqual(after10);
    expect(readRule({ kind: "afterDone", every: 0 })).toBeUndefined();
  });
});

describe("frazy (T2)", () => {
  const now = new Date(2026, 9, 5, 8); // poniedziałek, pierwszy w miesiącu, przed 9:00
  it.each([
    ["w pierwszy poniedziałek miesiąca", firstMon, at(2026, 10, 5)],
    ["w ostatni piątek miesiąca", lastFri, at(2026, 10, 30)],
    ["w drugą środę każdego miesiąca", { kind: "nthWeekday", days: [3], nth: 2 }, at(2026, 10, 14)],
    ["w trzeci czwartek miesiąca", { kind: "nthWeekday", days: [4], nth: 3 }, at(2026, 10, 15)],
  ])("%s", (text, rule, date) => {
    const r = parseRepeat(text, now);
    expect(r?.rule).toEqual(rule);
    expect(r?.date?.getTime()).toBe(date);
  });
  it("po 9:00 pierwszy termin jest za miesiąc", () => {
    expect(parseRepeat("w pierwszy poniedziałek miesiąca", new Date(2026, 9, 5, 10))?.date?.getTime()).toBe(at(2026, 11, 2));
  });
  it("co 10 dni od wykonania", () => {
    expect(parseRepeat("co 10 dni od wykonania", now)).toEqual({ rule: after10, date: null });
    expect(parseRepeat("co 0 dni od wykonania", now)).toBeNull();
  });
});

describe("kopia i import (T2)", () => {
  it.each([firstMon, lastFri, after10, { kind: "every", every: 366 }])("reguła %o przechodzi przez schemat notatki", (rule) => {
    expect(noteSchema.parse({ id: "a", title: "x", reminderRule: rule }).reminderRule).toEqual(rule);
  });
  it("zła reguła albo jej brak nie odrzuca notatki", () => {
    expect(noteSchema.parse({ id: "a", title: "x", reminderRule: { kind: "nthWeekday" } }).reminderRule).toBeUndefined();
    expect(noteSchema.parse({ id: "a", title: "x" }).reminderRule).toBeUndefined();
  });
});
