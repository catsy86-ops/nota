import { beforeEach, describe, expect, it } from "vitest";
import type { Note } from "@/lib/types/note";
import { afterReminderDone } from "./reminderDoneHooks";
import { doneRows, recordDone, reminderDoneStore } from "./reminderDone";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date(2026, 9, 5, 12).getTime();
const note = (id: string, extra: Partial<Note> = {}) => ({ id, title: id, content: "", labels: [], reminder: null, ...extra }) as unknown as Note;

beforeEach(() => reminderDoneStore.set([]));

describe("historia „Zrobione” (T4)", () => {
  it("najnowszy wpis jest pierwszy, a cofnięcie zdejmuje tylko swój", () => {
    recordDone("a", 1, now);
    const undo = recordDone("a", 2, now + 1);
    expect(reminderDoneStore.get().map((e) => e.due)).toEqual([2, 1]);
    undo();
    expect(reminderDoneStore.get().map((e) => e.due)).toEqual([1]);
  });

  it("wpisy starsze niż 30 dni odpadają przy zapisie i przy odczycie", () => {
    recordDone("a", 1, now - 31 * DAY);
    expect(doneRows(reminderDoneStore.get(), [note("a")], now)).toEqual([]);
    recordDone("b", 2, now);
    expect(reminderDoneStore.get().map((e) => e.noteId)).toEqual(["b"]);
  });

  it("notatka usunięta albo w koszu nie ma wiersza", () => {
    recordDone("a", 1, now); recordDone("b", 1, now); recordDone("c", 1, now);
    expect(doneRows(reminderDoneStore.get(), [note("a"), note("b", { trashed: true })], now).map((r) => r.note.id)).toEqual(["a"]);
  });

  it("wspólny punkt „po Gotowe” dopisuje historię i oddaje cofnięcie, a tytułu nie zapisuje", async () => {
    const undo = await afterReminderDone(note("sekret", { title: "Tajne" }), 7, "tile");
    expect(reminderDoneStore.get()).toMatchObject([{ noteId: "sekret", due: 7 }]);
    expect(JSON.stringify(reminderDoneStore.get())).not.toContain("Tajne");
    undo?.();
    expect(reminderDoneStore.get()).toEqual([]);
  });
});
