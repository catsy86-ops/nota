import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Note } from "@/lib/types/note";

const updateNote = vi.fn(), bulkTrash = vi.fn(), bulkRestore = vi.fn();
let notes: Note[] = [];
vi.mock("@/hooks/NotesProvider", () => ({ useNotesContext: () => ({ notes, updateNote, bulkTrash, bulkRestore }) }));
const undoToast = vi.fn();
vi.mock("@/lib/undoToast", () => ({ toastWithUndo: (...a: unknown[]) => undoToast(...a) }));

import { MergePairDialog } from "./MergePairDialog";

function note(over: Partial<Note> & { id: string }): Note {
  return {
    title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
    labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0,
    createdAt: 1, updatedAt: 1, ...over,
  } as Note;
}

describe("Scal podobne notatki (A-1)", () => {
  beforeEach(() => { updateNote.mockReset(); bulkTrash.mockReset(); bulkRestore.mockReset(); undoToast.mockReset(); });

  it("podgląd, zamiana kolejności, scalenie z Cofnij przywracającym obie", () => {
    const a = note({ id: "a", title: "Zakupy", content: "mleko" });
    const b = note({ id: "b", title: "Zakupy 2", content: "mleko, chleb" });
    notes = [a, b];
    const onMerged = vi.fn(), onOpenChange = vi.fn();
    render(<MergePairDialog pair={[a, b]} onOpenChange={onOpenChange} onMerged={onMerged} />);
    expect(screen.getByText("Zakupy", { selector: "span" })).toBeTruthy();
    expect(screen.getByTestId("merge-preview").textContent).toContain("chleb");
    fireEvent.click(screen.getByRole("button", { name: "Zamień" }));
    expect(screen.getByText("Zostaje:").parentElement?.textContent).toContain("Zakupy 2");
    fireEvent.click(screen.getByRole("button", { name: "Scal" }));
    expect(updateNote).toHaveBeenCalledWith("b", expect.objectContaining({ content: expect.stringContaining("mleko") }));
    expect(bulkTrash).toHaveBeenCalledWith(["a"]);
    expect(onMerged).toHaveBeenCalledWith("b");
    // „Cofnij” z dymku przywraca treść i notatkę z kosza.
    const undo = undoToast.mock.calls[0][1] as () => void;
    undo();
    expect(bulkRestore).toHaveBeenCalledWith(["a"]);
    expect(updateNote).toHaveBeenLastCalledWith("b", expect.objectContaining({ content: "mleko, chleb" }));
  });

  it("notatka prywatna — powód zamiast scalenia", () => {
    const a = note({ id: "a", title: "A" }), b = note({ id: "b", title: "B", locked: true } as Partial<Note> & { id: string });
    notes = [a, b];
    render(<MergePairDialog pair={[a, b]} onOpenChange={() => {}} />);
    expect(screen.getByRole("alert").textContent).toMatch(/prywatn/);
    expect((screen.getByRole("button", { name: "Scal" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
