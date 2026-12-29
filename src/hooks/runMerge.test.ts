import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/types/note";

vi.mock("@/lib/undoToast", () => ({ toastWithUndo: vi.fn() }));
vi.mock("@/lib/notify", () => ({ toast: Object.assign(vi.fn(), { info: vi.fn() }) }));
import { toastWithUndo } from "@/lib/undoToast";
import { yjsStore } from "@/lib/yjsStore";
import { runMerge } from "./runMerge";

const note = (id: string, content: string): Note => ({
  id, title: id, content, color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1,
});
const content = () => yjsStore.projectNotes().find((n) => n.id === "a")!.content;

describe("runMerge: „Cofnij”", () => {
  const bulkRestore = vi.fn();
  let undo: () => void;
  beforeEach(async () => {
    await yjsStore.resetForTests();
    await yjsStore.ready();
    vi.clearAllMocks();
    const chosen = [note("a", "pierwsza"), note("b", "druga")];
    chosen.forEach((n) => yjsStore.upsertNote(n));
    expect(runMerge(chosen, chosen, { updateNote: (id, patch) => yjsStore.patchNote(id, patch), bulkTrash: vi.fn(), bulkRestore })).toBe(true);
    undo = vi.mocked(toastWithUndo).mock.calls[0][1] as () => void;
  });

  it("bez zmian po scaleniu wraca treść sprzed scalenia", () => {
    expect(content()).toContain("druga");
    undo();
    expect(content()).toBe("pierwsza");
    expect(bulkRestore).toHaveBeenCalledWith(["b"]);
  });

  it("tekst dopisany po scaleniu zostaje, a źródła i tak wracają", () => {
    yjsStore.patchNote("a", { content: "scalone i dopisane" });
    undo();
    expect(content()).toBe("scalone i dopisane");
    expect(bulkRestore).toHaveBeenCalledWith(["b"]);
  });
});
