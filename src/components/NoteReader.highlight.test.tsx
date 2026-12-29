import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/types/note";
import { buildWikiIndex } from "@/lib/wikiLinks";

vi.mock("@/hooks/NotesProvider", () => ({
  useNotesContext: () => ({ notes: [], archivedNotes: [], folders: [], updateNote: vi.fn(), addSubpage: vi.fn() }),
}));

import { NoteReader } from "./NoteReader";

const note: Note = {
  id: "n1", title: "Łazienka u Kowalskich", content: "Płytki do łazienki na piętrze", color: "default",
  labels: [], order: 0, pinned: false, archived: false, trashed: false, trashedAt: null, priority: "none", images: [], reminder: null, folderId: null, createdAt: 1, updatedAt: 1,
  checklist: [{ id: "c1", text: "zmierzyć ŁAZIENKĘ", checked: false }],
};

// jsdom nie ma przewijania, a czytnik ustawia początek treści po otwarciu.
Element.prototype.scrollTo = vi.fn();

const marks = (searchQuery: string) => {
  render(
    <NoteReader note={note} mode="preview" searchQuery={searchQuery} knownTitles={new Set()} wikiIndex={buildWikiIndex([note])}
      onClose={vi.fn()} onEdit={vi.fn()} onShow={vi.fn()} resolveTitle={() => undefined} />,
  );
  return [...document.querySelectorAll("mark")].map((m) => m.textContent);
};

describe("NoteReader: zaznaczanie trafień", () => {
  it("zapytanie bez ogonków zaznacza tytuł, fragment treści i listę, a licznik liczy oba trafienia", () => {
    expect(marks("lazienk")).toEqual(["Łazienk", "łazienk", "ŁAZIENK"]);
    expect(screen.getByText("2 trafień")).toBeInTheDocument();
  });

  it("bez zapytania nic nie zaznacza", () => {
    expect(marks("")).toEqual([]);
  });
});
