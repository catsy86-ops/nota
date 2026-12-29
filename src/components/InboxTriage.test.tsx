import { useState, type Provider, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Note } from "@/lib/types/note";

const updateNote = vi.fn();
let initial: Note[] = [];
// Mały zamiennik magazynu: archiwizacja naprawdę zdejmuje notatkę z listy, bo od niej zależy tekst na końcu.
vi.mock("@/hooks/NotesProvider", async () => {
  const { createContext, useContext } = await import("react");
  const Ctx = createContext<unknown>(null);
  return { useNotesContext: () => useContext(Ctx), TestNotes: Ctx.Provider };
});

import * as provider from "@/hooks/NotesProvider";
import { InboxTriage } from "./InboxTriage";

const TestNotes = (provider as unknown as { TestNotes: Provider<unknown> }).TestNotes;

function Store({ children }: { children: ReactNode }) {
  const [all, setAll] = useState(initial);
  const setArchived = (id: string, archived: boolean) => setAll((list) => list.map((n) => (n.id === id ? { ...n, archived } : n)));
  const value = {
    notes: all.filter((n) => !n.archived), folders: [], allLabels: [], updateNote,
    archiveNote: (id: string) => setArchived(id, true),
    unarchiveNote: (id: string) => setArchived(id, false),
    trashNote: vi.fn(), restoreFromTrash: vi.fn(), addFolder: vi.fn(), addLabel: vi.fn(),
  };
  return <TestNotes value={value}>{children}</TestNotes>;
}

function open(count: number) {
  initial = Array.from({ length: count }, (_, i) => ({
    id: `n${i + 1}`, title: `Notatka ${i + 1}`, content: "", color: "default", pinned: false, archived: false, trashed: false,
    trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: i,
    createdAt: 1, updatedAt: 1,
  }) as unknown as Note);
  render(<Store><InboxTriage open onOpenChange={() => {}} /></Store>);
}

const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const dialogText = () => screen.getByRole("dialog").textContent;

beforeEach(() => updateNote.mockReset());
afterEach(cleanup);

describe("InboxTriage — „Zostaw” i „Cofnij”", () => {
  it("„Cofnij” wraca do zostawionej notatki i niczego w niej nie zmienia", () => {
    open(2);
    expect(screen.getByRole("button", { name: /^Cofnij/ })).toBeDisabled();
    click(/^Zostaw w skrzynce/);
    expect(screen.getByText("Notatka 2")).toBeInTheDocument();
    click(/^Cofnij/);
    expect(screen.getByText("Notatka 1")).toBeInTheDocument();
    expect(dialogText()).toContain("1 z 2");
    expect(updateNote).not.toHaveBeenCalled();
  });

  it("Ctrl+Z cofa po kolei: najpierw zostawienie, potem archiwizację", () => {
    open(2);
    click(/^Archiwizuj/);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "d" });
    expect(dialogText()).toContain("została 1 notatka");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "z", ctrlKey: true });
    expect(dialogText()).toContain("2 z 2");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "z", ctrlKey: true });
    expect(screen.getByText("Notatka 1")).toBeInTheDocument();
    for (let i = 0; i < 2; i++) click(/^Zostaw w skrzynce/);
    expect(dialogText()).toContain("zostały 2 notatki");
  });
});

describe("InboxTriage — tekst na końcu", () => {
  it.each([[1, "została 1 notatka"], [2, "zostały 2 notatki"], [5, "zostało 5 notatek"]])("po zostawieniu %i mówi: %s", (count, text) => {
    open(count);
    for (let i = 0; i < count; i++) click(/^Zostaw w skrzynce/);
    expect(dialogText()).toContain(`Gotowe — w skrzynce ${text}.`);
    expect(dialogText()).not.toMatch(/opróżniona|Wszystko, co było/);
    expect(screen.queryByTestId("sorted-stamp")).toBeNull();
    click(/^Cofnij ostatnią akcję/);
    expect(dialogText()).toContain(`${count} z ${count}`);
  });

  it("bez zostawionych notatek zostaje dawny tekst i pieczątka", () => {
    open(2);
    click(/^Archiwizuj/);
    click(/^Archiwizuj/);
    expect(dialogText()).toContain("Gotowe — skrzynka opróżniona.");
    expect(dialogText()).toContain("Wszystko, co było w skrzynce");
    expect(screen.getByTestId("sorted-stamp")).toBeInTheDocument();
  });
});
