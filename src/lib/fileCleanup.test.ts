import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { imageStore, GC_GRACE_MS } from "@/lib/imageStore";
import { gcInputs, removeUnusedFiles, scanUnusedFiles } from "./fileCleanup";
import type { Note } from "@/lib/types/note";

// TESTING.md (backlog): ręczne sprzątanie plików (Ustawienia → Kopia i dane). Używane pliki nie mogą zniknąć,
// a świeże (karencja 7 dni) czekają — mogą należeć do notatki, która jeszcze nie przyszła z innego urządzenia.

const T0 = new Date(2026, 11, 1, 12).getTime();
const put = (s: string) => imageStore.putBytes(new TextEncoder().encode(s), "image/png");

function note(id: string, images: string[]): Note {
  return {
    id, title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
    labels: [], reminder: null, priority: "none", images, checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0,
  };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  localStorage.clear();
  await yjsStore.resetForTests();
  await imageStore.resetForTests();
});
afterEach(() => vi.useRealTimers());

describe("fileCleanup", () => {
  it("dane nie wczytały się z dysku: sprzątanie nie rusza żadnego pliku", async () => {
    const photo = await put("zdjęcie notatki, której jeszcze nie widać");
    vi.setSystemTime(T0 + 2 * GC_GRACE_MS);
    const loaded = vi.spyOn(yjsStore, "loadedFromDisk").mockReturnValue(false);
    await expect(removeUnusedFiles()).rejects.toThrow();
    loaded.mockRestore();
    expect(imageStore.has(photo)).toBe(true);
    expect(await removeUnusedFiles()).toBe(1);
  });

  it("gcInputs: obrazy notatek są na liście używanych", async () => {
    const used = await put("używany");
    yjsStore.upsertNote(note("n1", [used]));
    expect((await gcInputs()).used.has(used)).toBe(true);
  });

  it("świeży nieużywany plik czeka na karencję; po niej jest liczony i usuwany, używany zostaje", async () => {
    const used = await put("używany");
    const orphan = await put("sierota");
    yjsStore.upsertNote(note("n1", [used]));

    expect(await scanUnusedFiles()).toEqual({ count: 0, bytes: 0 });
    expect(await removeUnusedFiles()).toBe(0);

    vi.setSystemTime(T0 + GC_GRACE_MS + 1);
    const scan = await scanUnusedFiles();
    expect(scan.count).toBe(1);
    expect(scan.bytes).toBeGreaterThan(0);
    expect(await removeUnusedFiles()).toBe(1);
    expect(imageStore.has(orphan)).toBe(false);
    expect(imageStore.has(used)).toBe(true);
    expect(await scanUnusedFiles()).toEqual({ count: 0, bytes: 0 });
  });

  it("ręczne sprzątanie pomija bezpiecznik „większość magazynu wygląda na nieużywaną”", async () => {
    for (let i = 0; i < 5; i++) await put(`sierota ${i}`);
    vi.setSystemTime(T0 + GC_GRACE_MS + 1);
    expect(await removeUnusedFiles()).toBe(5);
  });
});
