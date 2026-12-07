import { describe, it, expect, beforeEach } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import type { Note } from "@/lib/types/note";

// Które ścieżki zapisu zachowują klucz `futureContent` (pola treści z nowszej wersji po zdjęciu blokady).
// Decyzja 2026-12-07: pole jest w `Note`, więc przeżywa każdą ścieżkę — także nadpisanie, duplikat i kopię JSON.

const FUTURE = JSON.stringify({ futureField: { a: [1, 2] } });

function makeNote(over: Partial<Note> = {}): Note {
  return {
    id: "n1", title: "Tytuł", content: "Treść", color: "default", pinned: false, archived: false, trashed: false,
    trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
    order: 0, createdAt: 1_000, updatedAt: 1_000, ...over,
  };
}

function withFuture() {
  const store = createYjsStore(`fc-${crypto.randomUUID()}`);
  store.upsertNote(makeNote());
  expect(store.lockNote("n1", "v2.fake")).toBe(true);
  expect(store.unlockNote("n1", { title: "Tytuł", content: "Treść", checklist: [], labels: [] }, FUTURE)).toBe(true);
  expect(store.getFutureContent("n1")).toBe(FUTURE);
  return store;
}

beforeEach(() => { localStorage.clear(); });

describe("futureContent — ścieżki zapisu", () => {
  it("patchNote (edycja) zachowuje futureContent", () => {
    const store = withFuture();
    store.patchNote("n1", { content: "po edycji", title: "Nowy" });
    expect(store.getFutureContent("n1")).toBe(FUTURE);
  });

  it("upsertNote zachowuje futureContent", () => {
    const store = withFuture();
    const n = store.projectNotes().find((x) => x.id === "n1")!;
    store.upsertNote({ ...n, title: "Nadpisany" });
    expect(store.getFutureContent("n1")).toBe(FUTURE);
  });

  it("projekcja Note niesie futureContent jako nieprzeczytany napis", () => {
    const store = withFuture();
    const n = store.projectNotes().find((x) => x.id === "n1")!;
    expect(n.futureContent).toBe(FUTURE);
  });

  it("duplikat (useNotes.duplicateNote: projekcja + upsertNote) kopiuje futureContent", () => {
    const store = withFuture();
    const n = store.projectNotes().find((x) => x.id === "n1")!;
    store.upsertNote({ ...n, id: "kopia", title: "Tytuł (kopia)" });
    expect(store.getFutureContent("kopia")).toBe(FUTURE);
    expect(store.getFutureContent("n1")).toBe(FUTURE);
  });

  it("kopia zapasowa JSON (projectNotes → replaceAll) zachowuje futureContent", () => {
    const store = withFuture();
    const backupNotes = JSON.parse(JSON.stringify(store.projectNotes())) as Note[];
    const target = createYjsStore(`fc-${crypto.randomUUID()}`);
    target.replaceAll(backupNotes, [], [], []);
    expect(target.getFutureContent("n1")).toBe(FUTURE);
    store.replaceAll(backupNotes, [], [], []);
    expect(store.getFutureContent("n1")).toBe(FUTURE);
  });

  it("ponad 64 KB — nie trafia do dokumentu (notatkę prywatną sprawdza test ponownej blokady)", () => {
    const store = createYjsStore(`fc-${crypto.randomUUID()}`);
    store.upsertNote(makeNote({ id: "big", futureContent: "x".repeat(64 * 1024 + 1) }));
    expect(store.getFutureContent("big")).toBeNull();
  });

  it("kopia dzienna / synchronizacja (cały Y.Doc: encodeSyncState → mergeSyncState) zachowuje futureContent", () => {
    const store = withFuture();
    const target = createYjsStore(`fc-${crypto.randomUUID()}`);
    target.mergeSyncState(store.encodeSyncState());
    expect(target.getFutureContent("n1")).toBe(FUTURE);
  });

  it("ponowna blokada (lockNote) usuwa jawną kopię futureContent", () => {
    const store = withFuture();
    store.lockNote("n1", "v2.fake2");
    expect(store.getFutureContent("n1")).toBeNull();
  });
});
