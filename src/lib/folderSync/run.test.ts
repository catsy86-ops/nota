import { describe, expect, it } from "vitest";
import type { Folder, Note } from "@/lib/types/note";
import { sha256Hex } from "@/lib/sha256";
import { memoryFs } from "./dirFs";
import { syncFolder, type FolderSyncStore } from "./run";

const T = new Date(2026, 11, 12, 10, 0).getTime();
const note = (over: Partial<Note>): Note => ({
  id: "n1", title: "Zakupy", content: "Mleko", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: T, updatedAt: T, ...over,
}) as Note;

/** Atrapa magazynu: notatki w pamięci, zegar przesuwany ręcznie, historia wersji jako lista. */
function fakeStore(initial: Note[], folders: Folder[] = []) {
  let clock = T;
  const notes = new Map(initial.map((n) => [n.id, n]));
  const versions: { id: string; title: string; content: string }[] = [];
  const editing = new Set<string>();
  const store: FolderSyncStore = {
    notes: () => [...notes.values()],
    folders: () => folders,
    propDefs: () => [],
    patch: (id, u) => { const n = notes.get(id); if (n) notes.set(id, { ...n, ...u, updatedAt: (clock += 60_000) }); },
    create: (n) => notes.set(n.id, n),
    trash: (id) => store.patch(id, { trashed: true, trashedAt: clock }),
    ensureFolder: (names) => {
      if (!names.length) return null;
      const name = names[names.length - 1];
      const found = folders.find((f) => f.name.toLowerCase() === name.toLowerCase());
      if (found) return found.id;
      const f = { id: `f-${name}`, name, color: "default", emoji: null, parentId: null, order: 0, createdAt: clock, updatedAt: clock } as Folder;
      folders.push(f);
      return f.id;
    },
    saveVersion: (id, title, content) => versions.push({ id, title, content }),
    isEditing: (id) => editing.has(id),
  };
  return { store, notes, versions, editing, bump: (id: string, u: Partial<Note>) => store.patch(id, u) };
}

let seq = 0;
const ids = () => `id-${++seq}`;

describe("syncFolder — przebieg na atrapie folderu", () => {
  it("aplikacja → plik → zmiana na dysku → notatka → plik odświeżony → spokój", async () => {
    const fs = memoryFs();
    const s = fakeStore([note({})]);
    expect((await syncFolder(fs, s.store, ids)).written).toBe(1);
    expect(fs.files.get("Zakupy.md")).toContain("Mleko");

    fs.files.set("Zakupy.md", fs.files.get("Zakupy.md")!.replace("Mleko", "Mleko i kawa"));
    expect((await syncFolder(fs, s.store, ids)).imported).toBe(1);
    expect(s.notes.get("n1")!.content).toBe("Mleko i kawa");

    const third = await syncFolder(fs, s.store, ids);
    expect(third).toMatchObject({ written: 1, imported: 0, conflicts: 0 });
    expect(await syncFolder(fs, s.store, ids)).toMatchObject({ written: 0, imported: 0, removed: 0, created: 0 });
  });

  it("nowy plik w podkatalogu tworzy notatkę w nowym folderze i dostaje frontmatter w następnym przebiegu", async () => {
    const fs = memoryFs({ "Budowa/Rury.md": "PEX 16 mm\n\n- [ ] kolano\n- [x] mufa" });
    const s = fakeStore([]);
    expect((await syncFolder(fs, s.store, ids)).created).toBe(1);
    const created = [...s.notes.values()][0];
    expect(created).toMatchObject({ title: "Rury", content: "PEX 16 mm", folderId: "f-Budowa" });
    expect(created.checklist.map((c) => [c.text, c.checked])).toEqual([["kolano", false], ["mufa", true]]);
    await syncFolder(fs, s.store, ids);
    expect(fs.files.get("Budowa/Rury.md")).toContain('title: "Rury"');
  });

  it("konflikt zapisuje wersję z dysku w historii, a w pliku zostaje wersja z aplikacji", async () => {
    const fs = memoryFs();
    const s = fakeStore([note({})]);
    await syncFolder(fs, s.store, ids);
    fs.files.set("Zakupy.md", fs.files.get("Zakupy.md")!.replace("Mleko", "z dysku"));
    s.bump("n1", { content: "z aplikacji" });
    expect((await syncFolder(fs, s.store, ids)).conflicts).toBe(1);
    expect(s.versions).toEqual([{ id: "n1", title: "Zakupy", content: "z dysku" }]);
    expect(fs.files.get("Zakupy.md")).toContain("z aplikacji");
    expect(s.notes.get("n1")!.content).toBe("z aplikacji");
  });

  it("zmiana z dysku czeka, dopóki notatka jest otwarta w edytorze", async () => {
    const fs = memoryFs();
    const s = fakeStore([note({})]);
    await syncFolder(fs, s.store, ids);
    fs.files.set("Zakupy.md", fs.files.get("Zakupy.md")!.replace("Mleko", "Ser"));
    s.editing.add("n1");
    expect((await syncFolder(fs, s.store, ids)).deferred).toBe(1);
    expect(s.notes.get("n1")!.content).toBe("Mleko");
    s.editing.delete("n1");
    expect((await syncFolder(fs, s.store, ids)).imported).toBe(1);
    expect(s.notes.get("n1")!.content).toBe("Ser");
  });

  it("plik usunięty na dysku przenosi notatkę do kosza, a jej plik nie wraca", async () => {
    const fs = memoryFs();
    const s = fakeStore([note({})]);
    await syncFolder(fs, s.store, ids);
    fs.files.delete("Zakupy.md");
    expect((await syncFolder(fs, s.store, ids)).trashed).toBe(1);
    expect(s.notes.get("n1")!.trashed).toBe(true);
    await syncFolder(fs, s.store, ids);
    expect(fs.files.has("Zakupy.md")).toBe(false);
  });

  it("zablokowany plik nie zatrzymuje reszty, a powtórka nie dubluje notatek z dysku (przegląd)", async () => {
    const fs = memoryFs({ "Nowa.md": "z dysku", "Druga.md": "też z dysku" });
    const realWrite = fs.write;
    fs.write = async (path, text) => { if (path === "Nowa.md") throw new Error("plik zablokowany"); return realWrite(path, text); };
    const s = fakeStore([note({})]);
    const first = await syncFolder(fs, s.store, ids);
    expect(first.failed).toBe(1);
    expect(fs.files.get("Zakupy.md")).toContain("Mleko");
    expect([...s.notes.values()].map((n) => n.title).sort()).toEqual(["Druga", "Zakupy"]);
    fs.write = realWrite;
    await syncFolder(fs, s.store, ids);
    await syncFolder(fs, s.store, ids);
    expect([...s.notes.values()].map((n) => n.title).sort()).toEqual(["Druga", "Nowa", "Zakupy"]);
    expect([...fs.files.keys()].filter((k) => k.endsWith(".md")).sort()).toEqual(["Druga.md", "Nowa.md", "Zakupy.md"]);
  });

  it("utracony manifest: kolejny przebieg nie tworzy kopii plików ani notatek (przegląd)", async () => {
    const fs = memoryFs();
    const s = fakeStore([note({}), note({ id: "n2", title: "Rury" })]);
    await syncFolder(fs, s.store, ids);
    fs.files.delete(".notki/stan.json");
    await syncFolder(fs, s.store, ids);
    expect([...fs.files.keys()].filter((k) => k.endsWith(".md")).sort()).toEqual(["Rury.md", "Zakupy.md"]);
    expect(s.notes.size).toBe(2);
  });

  it("notatka prywatna nigdy nie trafia na dysk", async () => {
    const fs = memoryFs();
    await syncFolder(fs, fakeStore([note({ id: "p", title: "PIN", content: "1234", locked: true })]).store, ids);
    expect([...fs.files.keys()]).toEqual([".notki/stan.json"]);
  });
});

describe("F-1: obrazy do _zalaczniki/", () => {
  const H1 = "a".repeat(64), H2 = "b".repeat(64), HSVG = "c".repeat(64);
  const blobs: Record<string, Blob> = {
    [H1]: new Blob([new Uint8Array([1])], { type: "image/png" }),
    [H2]: new Blob([new Uint8Array([2])], { type: "image/jpeg" }),
    [HSVG]: new Blob(["<svg/>"], { type: "image/svg+xml" }),
  };
  it("zapisuje pliki obrazów i osadzenia w .md; edycja pliku nie wciąga osadzeń do treści; SVG i prywatne odpadają", async () => {
    const fs = memoryFs();
    const { store, notes } = fakeStore([
      note({ id: "n1", images: [H1, H2, HSVG] }),
      note({ id: "n2", title: "Sekret", locked: true, images: [H2] } as Partial<Note>),
    ]);
    store.image = async (h) => blobs[h];
    const r = await syncFolder(fs, store, ids);
    expect(r.attachments).toBe(2);
    expect([...fs.files.keys()].filter((p) => p.startsWith("_zalaczniki/")).sort()).toEqual([`_zalaczniki/${H1}.png`, `_zalaczniki/${H2}.jpg`]);
    const md = fs.files.get("Zakupy.md")!;
    expect(md).toContain(`<!-- obrazy -->`);
    expect(md).toContain(`![[_zalaczniki/${H1}.png]]`);
    expect(md).not.toContain(HSVG);
    // Edycja treści na dysku: obrazy zostają w notatce, a sekcja nie trafia do treści.
    fs.files.set("Zakupy.md", md.replace("Mleko", "Mleko i chleb"));
    await syncFolder(fs, store, ids);
    expect(notes.get("n1")!.content).toBe("Mleko i chleb");
    expect(notes.get("n1")!.images).toEqual([H1, H2, HSVG]);
    // Drugi przebieg nie zapisuje plików obrazów ponownie.
    expect((await syncFolder(fs, store, ids)).attachments).toBe(0);
  });

  it("B2.2: obraz osadzony w treści zostaje w swoim miejscu i nie powtarza się po znaczniku; edycja na dysku go zachowuje", async () => {
    const fs = memoryFs();
    const inline = `Przed\n![[_zalaczniki/${H1}.png]]\nPo`;
    const { store, notes } = fakeStore([note({ id: "n1", content: inline, images: [H1, H2] })]);
    store.image = async (h) => blobs[h];
    const r = await syncFolder(fs, store, ids);
    expect(r.attachments).toBe(2);
    const md = fs.files.get("Zakupy.md")!;
    expect(md.split(`![[_zalaczniki/${H1}.png]]`)).toHaveLength(2);
    expect(md.indexOf(`![[_zalaczniki/${H1}.png]]`)).toBeLessThan(md.indexOf("<!-- obrazy -->"));
    expect(md.slice(md.indexOf("<!-- obrazy -->"))).toContain(`![[_zalaczniki/${H2}.jpg]]`);
    fs.files.set("Zakupy.md", md.replace("Po", "Po zmianie"));
    await syncFolder(fs, store, ids);
    expect(notes.get("n1")!.content).toBe(`Przed\n![[_zalaczniki/${H1}.png]]\nPo zmianie`);
    expect(notes.get("n1")!.images).toEqual([H1, H2]);
  });

  it("F-1 krok 2: obraz dopisany w Obsidianie trafia do magazynu i do notatki; fałszywa nazwa i obcy typ odpadają", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 8, 7]);
    const png = () => Object.assign(new Blob([bytes], { type: "image/png" }), { arrayBuffer: async () => bytes.buffer as ArrayBuffer });
    const good = await sha256Hex(bytes);
    const fake = "d".repeat(64);
    const stored = new Map<string, Blob>();
    const fs = memoryFs();
    const { store, notes } = fakeStore([note({ id: "n1" })]);
    store.hasImage = async (h) => stored.has(h);
    store.putImage = async (b) => { const h = await sha256Hex(bytes); stored.set(h, b); return h; };
    await syncFolder(fs, store, ids);
    await fs.writeAttachment(`${good}.png`, png());
    await fs.writeAttachment(`${fake}.png`, png());
    const md = fs.files.get("Zakupy.md")!;
    fs.files.set("Zakupy.md", `${md.trimEnd()}

![[_zalaczniki/${good}.png]]

![[_zalaczniki/${fake}.png]]
`);
    expect((await syncFolder(fs, store, ids)).imported).toBe(1);
    expect(notes.get("n1")!.images).toEqual([good]);
    expect(stored.has(good)).toBe(true);
    // Drugi przebieg niczego nie dubluje.
    await syncFolder(fs, store, ids);
    expect(notes.get("n1")!.images).toEqual([good]);
  });
});
