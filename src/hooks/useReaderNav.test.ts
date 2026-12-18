import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Note } from "@/hooks/useNotes";
import { useReaderNav } from "./useReaderNav";

const note = (id: string, extra: Partial<Note> = {}): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0, ...extra,
});

function render(notes: Note[], opts: { presenting?: string; selected?: string[] } = {}) {
  return renderHook(() => useReaderNav({
    notes, archivedNotes: [], trashedNotes: [], visibleNotes: notes,
    presentingNoteId: opts.presenting ?? null, setPresentingNoteId: vi.fn(),
    paletteOpen: true, selectedIds: new Set(opts.selected ?? []), openNote: vi.fn(),
  })).result.current;
}

/**
 * 1.15: kopiowanie do schowka idzie przez czytnik (`readerNote`) i paletę (`copyTarget`). Notatka prywatna nie może
 * być żadnym z nich — wtedy schowek nie dostaje jej treści i nie trzeba go czyścić jak po kodzie awaryjnym skarbca.
 */
describe("useReaderNav — notatki prywatne poza czytnikiem i kopiowaniem", () => {
  it("prywatna w prezentacji: brak notatki czytnika i celu kopiowania", () => {
    const r = render([note("p", { locked: true, vault: "v1.a.b" })], { presenting: "p" });
    expect(r.readerNote).toBeNull();
    expect(r.copyTarget).toBeNull();
  });

  it("jedyna zaznaczona prywatna nie jest celem kopiowania; jawna jest", () => {
    expect(render([note("p", { locked: true })], { selected: ["p"] }).copyTarget).toBeNull();
    expect(render([note("j")], { selected: ["j"] }).copyTarget?.id).toBe("j");
  });

  it("kroki ←/→ czytnika omijają prywatne", () => {
    const r = render([note("a"), note("p", { locked: true }), note("b")], { presenting: "a" });
    expect(r.readerSteps.next).toBe("b");
  });
});
