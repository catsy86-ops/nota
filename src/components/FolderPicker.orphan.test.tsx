import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Folder } from "@/hooks/useNotes";
import { FolderPicker } from "./FolderPicker";

/**
 * 4.7 planu dopracowania: folder bez rodzica w danych. Stan powstaje, gdy jeden telefon usuwa folder, a drugi w tym samym czasie
 * (bez łączności) dodaje w nim podfolder: `deleteFolder` usuwa tylko potomków, których sam widzi.
 */
const folder = (id: string, name: string, parentId: string | null): Folder => ({ id, name, color: "default", emoji: null, parentId, order: 0, createdAt: 1 } as Folder);
const open = (folders: Folder[]) => {
  render(<TooltipProvider><FolderPicker folders={folders} currentFolderId={null} onSelect={vi.fn()} /></TooltipProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Folder" }));
};

describe("wybór folderu (4.7)", () => {
  it("podfolder istniejącego folderu jest na liście", () => {
    open([folder("a", "Dom", null), folder("b", "Remont", "a")]);
    expect(screen.getByRole("button", { name: "Remont" })).toBeInTheDocument();
  });

  // Znaleziony błąd: lista (i pasek boczny, `AppSidebar.tsx`) zaczyna od folderów z `parentId` pustym, więc sierota i jej
  // notatki w tym folderze są niewidoczne w drzewie. Naprawione 2026-12-24.
  it("podfolder, którego rodzic zniknął na innym telefonie, nadal jest na liście", () => {
    open([folder("a", "Dom", null), folder("c", "Sierota", "usuniety")]);
    expect(screen.getByRole("button", { name: "Dom" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sierota" })).toBeInTheDocument();
  });
});
