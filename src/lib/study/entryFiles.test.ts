import { describe, expect, it, vi } from "vitest";
import { imageStore } from "@/lib/imageStore";
import { addJournalEntry, removeJournalEntry } from "./store";
import { entryFileRefs } from "./journalRefs";

const ref = (c: string) => c.repeat(64);

describe("pliki usuniętego wpisu (1.E)", () => {
  it("lista obejmuje zdjęcia, zdjęcia po naprawie, oryginały rysunków, nagrania i podpisy", () => {
    expect(entryFileRefs({
      images: [ref("a"), "nie-klucz"], after: [ref("b")], drawnFrom: { [ref("a")]: ref("c") },
      recordings: [{ hash: ref("d"), size: 9e9 }], workSignature: ref("e"),
    }).sort()).toEqual(["a", "b", "c", "d", "e"].map(ref));
  });

  it("usunięcie wpisu odnawia karencję jego plików", () => {
    const touch = vi.spyOn(imageStore, "touch").mockResolvedValue();
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Rura", site: "Lipowa 5", images: [ref("a")] })!;
    removeJournalEntry(e.id);
    expect(touch).toHaveBeenCalledWith([ref("a")]);
    touch.mockClear();
    removeJournalEntry("nie-ma");
    expect(touch).not.toHaveBeenCalled();
  });
});
