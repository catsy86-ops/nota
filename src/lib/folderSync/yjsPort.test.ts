import "fake-indexeddb/auto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { versionsStore } from "@/lib/versionsStore";
import { yjsStore } from "@/lib/yjsStore";
import type { Note } from "@/lib/types/note";
import { yjsFolderSyncStore as port } from "./yjsPort";

const note = (over: Partial<Note>): Note => ({
  id: "p1", title: "Zakupy", content: "Mleko", color: "default", pinned: true, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...over,
}) as Note;
const get = (id: string) => port.notes().find((n) => n.id === id);

beforeAll(() => yjsStore.ready());
beforeEach(() => { yjsStore.removeNotes(port.notes().map((n) => n.id)); port.folders().forEach((f) => yjsStore.removeFolder(f.id)); });

describe("port synchronizacji folderu na prawdziwym magazynie", () => {
  it("treść z dysku zapisuje poprzednią do historii; sam tytuł nie", () => {
    port.create(note({ id: "h1" }));
    const before = versionsStore.get("h1").length;
    port.patch("h1", { title: "Zakupy na budowę" });
    expect(versionsStore.get("h1")).toHaveLength(before);
    port.patch("h1", { content: "Mleko, chleb" });
    expect(get("h1")?.content).toBe("Mleko, chleb");
    expect(versionsStore.get("h1")).toHaveLength(before + 1);
    expect(versionsStore.get("h1").map((v) => v.content)).toContain("Mleko");
  });

  it("skasowany plik = Kosz, a nie usunięcie notatki", () => {
    port.create(note({ id: "k1" }));
    port.trash("k1");
    expect(get("k1")).toMatchObject({ trashed: true, pinned: false, archived: false });
    expect(get("k1")?.trashedAt).toBeGreaterThan(0);
  });

  it("katalogi: brakujące poziomy powstają raz, wielkość liter nie robi dubla, ta sama nazwa na innym poziomie to inny folder", () => {
    expect(port.ensureFolder([])).toBeNull();
    const leaf = port.ensureFolder(["Praca", "Lipowa"]);
    expect(port.ensureFolder(["praca", "LIPOWA"])).toBe(leaf);
    expect(port.folders()).toHaveLength(2);
    const top = port.ensureFolder(["Lipowa"]);
    expect(top).not.toBe(leaf);
    expect(port.folders().find((f) => f.id === leaf)?.parentId).toBe(port.ensureFolder(["Praca"]));
  });
});
