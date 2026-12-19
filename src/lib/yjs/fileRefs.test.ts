import { beforeEach, describe, expect, it } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { clearAllStorage } from "@/lib/notesStore";
import { ATTACHMENT_SYNC_MAX_BYTES } from "@/lib/attachments";
import { createYStudy } from "@/lib/study/yStudy";
import type { Note } from "@/lib/types/note";

// TESTING.md (backlog): odwołania do bajtów — wejście GC (co jest używane) i synchronizacji plików (co wolno wysłać).
// Błąd tu kasuje zdjęcia (GC) albo wysyła lokalne pliki innemu urządzeniu.

const ref = (c: string) => c.repeat(64);
const IMG = ref("a"), IMG2 = ref("b"), SMALL = ref("c"), BIG = ref("d"), TRASHED = ref("e"), JOURNAL = ref("f");

function note(overrides: Partial<Note>): Note {
  return {
    id: "n", title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
    labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0,
    ...overrides,
  };
}

beforeEach(async () => {
  localStorage.clear();
  await clearAllStorage();
});

describe("fileRefs — referencedImages i syncableRefs", () => {
  it("B2.2: obraz osadzony w treści jest używany i jedzie do innych urządzeń, nawet spoza listy obrazów", () => {
    const s = createYjsStore(`refs-${crypto.randomUUID()}`);
    s.upsertNote(note({ id: "a", content: `Przed\n![[_zalaczniki/${IMG2}.png]]\nPo`, images: [IMG] }));
    expect(s.referencedImages()).toEqual(new Set([IMG, IMG2]));
    expect(s.syncableRefs().has(IMG2)).toBe(true);
    expect(s.noteFileRefs(["a"]).sort()).toEqual([IMG, IMG2].sort());
  });

  it("obrazy i załączniki notatek, także w Koszu i współdzielone, są używane", () => {
    const s = createYjsStore(`refs-${crypto.randomUUID()}`);
    s.upsertNote(note({ id: "a", images: [IMG, IMG2], attachments: [{ hash: SMALL, name: "a.pdf", size: 10, type: "application/pdf" }] }));
    s.upsertNote(note({ id: "b", images: [IMG] }));
    s.upsertNote(note({ id: "t", images: [TRASHED], trashed: true, trashedAt: 1 }));
    expect(s.referencedImages()).toEqual(new Set([IMG, IMG2, SMALL, TRASHED]));
  });

  it("załącznik ponad limit synchronizacji jest używany (GC go nie rusza), ale nie jedzie do innego urządzenia", () => {
    const s = createYjsStore(`refs-${crypto.randomUUID()}`);
    s.upsertNote(note({ id: "a", images: [IMG], attachments: [
      { hash: SMALL, name: "maly.pdf", size: ATTACHMENT_SYNC_MAX_BYTES, type: "application/pdf" },
      { hash: BIG, name: "duzy.pdf", size: ATTACHMENT_SYNC_MAX_BYTES + 1, type: "application/pdf" },
    ] }));
    expect(s.referencedImages().has(BIG)).toBe(true);
    const sync = s.syncableRefs();
    expect(sync.has(IMG)).toBe(true);
    expect(sync.has(SMALL)).toBe(true);
    expect(sync.has(BIG)).toBe(false);
    expect(s.referencedAttachments().get(BIG)?.name).toBe("duzy.pdf");
  });

  it("zdjęcia dziennika budowy z tego samego dokumentu są używane i wysyłane", () => {
    const s = createYjsStore(`refs-${crypto.randomUUID()}`);
    const study = createYStudy(s.doc);
    study.mergeIn({ journal: [{ id: "j1", at: 1, kind: "ok", topic: null, text: "Zdjęcie", site: "Lipowa", checked: [], images: [JOURNAL] }] } as never, "dev-test");
    expect(s.referencedImages().has(JOURNAL)).toBe(true);
    expect(s.syncableRefs().has(JOURNAL)).toBe(true);
  });

  it("noteFileRefs zwraca pliki tylko podanych notatek; nieznane id pomija", () => {
    const s = createYjsStore(`refs-${crypto.randomUUID()}`);
    s.upsertNote(note({ id: "a", images: [IMG], attachments: [{ hash: SMALL, name: "a.pdf", size: 1, type: "" }] }));
    s.upsertNote(note({ id: "b", images: [IMG2] }));
    expect(new Set(s.noteFileRefs(["a", "brak"]))).toEqual(new Set([IMG, SMALL]));
  });

  it("usunięta notatka przestaje trzymać swoje pliki", () => {
    const s = createYjsStore(`refs-${crypto.randomUUID()}`);
    s.upsertNote(note({ id: "a", images: [IMG] }));
    s.upsertNote(note({ id: "b", images: [IMG2] }));
    s.removeNote("a");
    expect(s.referencedImages()).toEqual(new Set([IMG2]));
  });
});
