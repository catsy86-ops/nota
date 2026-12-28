import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const exportToJSON = vi.hoisted(() => vi.fn(async () => ({ filename: "x.json", size: 1 })));
vi.mock("@/lib/backup/download", () => ({ exportToJSON }));
vi.mock("@/hooks/NotesProvider", () => ({ useNotesContext: () => ({ notes: [], archivedNotes: [], folders: [], propDefs: [] }) }));

import { getLastBackup } from "@/lib/backupReminder";
import { Button } from "@/components/ui/button";
import { ImportExportMenu } from "./ImportExportMenu";

afterEach(cleanup);

describe("menu eksportu", () => {
  it("eksport samych notatek nie udaje pełnej kopii: przypomnienie o kopii zostaje", async () => {
    localStorage.clear();
    render(<ImportExportMenu onImport={() => {}}><Button>Eksport</Button></ImportExportMenu>);
    fireEvent.keyDown(screen.getByRole("button", { name: "Eksport" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Eksportuj notatki (JSON)" }));
    await waitFor(() => expect(exportToJSON).toHaveBeenCalled());
    await Promise.resolve();
    expect(getLastBackup()).toBe(0);
  });
});
