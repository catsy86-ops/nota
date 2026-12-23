import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/types/note";
import { bulkReminderChanges } from "./reminderBulk";
import { filterReminders, NO_REMINDER_FILTER } from "./reminderFilter";
import { mergeSpec } from "./reminderSpec";

const now = new Date(2026, 9, 5, 12).getTime(); // poniedziałek
const at = (d: number, h: number) => new Date(2026, 9, d, h).getTime();
const note = (id: string, extra: Partial<Note>) => ({ id, title: id, content: "", labels: [], reminder: null, ...extra }) as unknown as Note;

const once = note("once", { reminder: at(5, 9), labels: ["dom"] });
const daily = note("daily", { reminder: at(5, 9), reminderRepeat: "daily", reminderLead: 15, priority: "high" });
const none = note("none", {});

describe("akcje zbiorcze terminów (T3)", () => {
  it("pomija notatki bez terminu", () => {
    expect(bulkReminderChanges([once, none], "done", now).map((c) => c.note.id)).toEqual(["once"]);
  });

  it("„Gotowe”: jednorazowy znika, seria idzie do następnego wystąpienia", () => {
    const [a, b] = bulkReminderChanges([once, daily], "done", now);
    expect(a.patch.reminder).toBeNull();
    expect(b.patch.reminder).toBe(at(6, 9));
  });

  it("„Jutro” i „Odłóż do…” przesuwają jedno wystąpienie serii", () => {
    expect(bulkReminderChanges([once], "tomorrow9", now)[0].patch.reminder).toBe(at(6, 9));
    const [c] = bulkReminderChanges([daily], { at: at(5, 20) }, now);
    expect(c.patch).toMatchObject({ reminder: at(5, 20), reminderBase: at(5, 9) });
  });

  it("„Zdejmij termin” kończy też serię, a „Cofnij” przywraca wszystkie pola", () => {
    const [c] = bulkReminderChanges([daily], "clear", now);
    const cleared = mergeSpec(daily, c.patch);
    expect(cleared).toMatchObject({ reminder: null, reminderRepeat: "none" });
    expect(cleared.reminderLead).toBeUndefined();
    expect(mergeSpec(cleared, c.prev)).toMatchObject({ reminder: at(5, 9), reminderRepeat: "daily", reminderLead: 15 });
  });
});

describe("filtr Terminów (T3)", () => {
  const all = [once, daily];
  it("bez filtra oddaje tę samą tablicę", () => {
    expect(filterReminders(all, NO_REMINDER_FILTER)).toBe(all);
  });
  it.each([
    [{ kind: "series", label: null }, ["daily"]],
    [{ kind: "single", label: null }, ["once"]],
    [{ kind: "important", label: null }, ["daily"]],
    [{ kind: "all", label: "dom" }, ["once"]],
    [{ kind: "series", label: "dom" }, []],
  ] as const)("%o", (f, ids) => {
    expect(filterReminders(all, f).map((n) => n.id)).toEqual(ids);
  });
});
