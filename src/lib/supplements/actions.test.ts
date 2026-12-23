import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupplement, deleteSupplement, editSupplement, type SupplementNotes } from "./actions";
import { addSupplement, removeSupplement, supplementDump } from "./store";

/** CW4: na prawdziwym magazynie odżywek; notatki są atrapą, bo liczy się, które z nich powstają i znikają. */
const notes = { addNote: vi.fn(), updateNote: vi.fn(), trashNote: vi.fn(), restoreFromTrash: vi.fn() } satisfies SupplementNotes;
const list = () => supplementDump().list;

beforeEach(() => {
  for (const s of list()) removeSupplement(s.id);
  vi.clearAllMocks();
  let n = 0;
  notes.addNote.mockImplementation(() => `note-${++n}`);
});

const input = { name: " Kreatyna ", dose: "1 łyżka", when: "rano" as const };

describe("odżywka i jej przypomnienie (CW4)", () => {
  it("dodanie z godziną zakłada dzienną notatkę i zapamiętuje jej id; bez godziny — nie", () => {
    expect(createSupplement(notes, { ...input, remindAt: "07:30" })).toMatchObject({ name: "Kreatyna", remindAt: "07:30", reminderNoteId: "note-1" });
    expect(notes.addNote.mock.calls[0][0]).toBe("Kreatyna — 1 łyżka");
    expect(notes.updateNote).toHaveBeenCalledWith("note-1", { reminderRepeat: "daily" });
    expect(createSupplement(notes, input)?.reminderNoteId).toBeUndefined();
    expect(createSupplement(notes, { ...input, name: "  " })).toBeNull();
    expect(notes.addNote).toHaveBeenCalledTimes(1);
  });

  it("odrzucony zapis (pełna lista) wyrzuca świeżą notatkę", () => {
    for (let i = 0; i < 50; i++) addSupplement({ name: `s${i}`, when: "rano" });
    expect(createSupplement(notes, { ...input, remindAt: "07:30" })).toBeNull();
    expect(notes.trashNote).toHaveBeenCalledWith("note-1");
  });

  it("ta sama godzina: tylko nowy tytuł, „Cofnij” przywraca pola i tytuł", () => {
    const s = createSupplement(notes, { ...input, remindAt: "07:30" })!;
    const undo = editSupplement(notes, s, { ...input, dose: "2 łyżki", remindAt: "07:30" })!;
    expect(notes.updateNote).toHaveBeenLastCalledWith("note-1", { title: "Kreatyna — 2 łyżki" });
    expect(notes.trashNote).not.toHaveBeenCalled();
    undo();
    expect(list()).toEqual([s]);
    expect(notes.updateNote).toHaveBeenLastCalledWith("note-1", { title: "Kreatyna — 1 łyżka" });
  });

  it("inna godzina: nowa notatka, stara do kosza; „Cofnij” odwraca oba kroki", () => {
    const s = createSupplement(notes, { ...input, remindAt: "07:30" })!;
    const undo = editSupplement(notes, s, { ...input, remindAt: "20:00" })!;
    expect(list()[0]).toMatchObject({ remindAt: "20:00", reminderNoteId: "note-2" });
    expect(notes.trashNote).toHaveBeenCalledWith("note-1");
    undo();
    expect(notes.trashNote).toHaveBeenLastCalledWith("note-2");
    expect(notes.restoreFromTrash).toHaveBeenCalledWith("note-1");
    expect(list()).toEqual([s]);
  });

  it("odżywka usunięta gdzie indziej: edycja nic nie zapisuje i nie zostawia notatki", () => {
    const s = createSupplement(notes, input)!;
    removeSupplement(s.id);
    expect(editSupplement(notes, s, { ...input, remindAt: "08:00" })).toBeNull();
    expect(notes.trashNote).toHaveBeenCalledWith("note-1");
    expect(deleteSupplement(notes, s)).toBeNull();
  });

  it("usunięcie wyrzuca przypomnienie, „Cofnij” przywraca oba", () => {
    const s = createSupplement(notes, { ...input, remindAt: "07:30" })!;
    const undo = deleteSupplement(notes, s)!;
    expect(list()).toEqual([]);
    expect(notes.trashNote).toHaveBeenCalledWith("note-1");
    undo();
    expect(list()).toEqual([s]);
    expect(notes.restoreFromTrash).toHaveBeenCalledWith("note-1");
  });
});
