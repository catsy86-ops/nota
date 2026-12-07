import { describe, expect, it } from "vitest";
import { isRestorablePath, readLastSeen, RESUME_TODAY_AFTER_MS, writeLastSeen } from "./resumeView";

const NOW = 1_800_000_000_000;

describe("resumeView (Q3.4, QL-3) — zapis ostatniego miejsca", () => {
  it("próg 4 h i ścieżki do przywrócenia", () => {
    expect(RESUME_TODAY_AFTER_MS).toBe(4 * 60 * 60 * 1000);
    expect(isRestorablePath("/kalendarz")).toBe(true);
    for (const p of ["/share?share-title=x", "/notatka/a?akcja=done", "/?new=list", "//zly.example", "https://x"]) {
      expect(isRestorablePath(p)).toBe(false);
    }
  });

  it("zapis i odczyt odporne na śmieci w pamięci", () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    expect(readLastSeen(store)).toBeNull();
    writeLastSeen({ at: NOW, path: "/praca" }, store);
    expect(readLastSeen(store)).toEqual({ at: NOW, path: "/praca" });
    mem.set("kaczy.lastSeen.v1", "{zły json");
    expect(readLastSeen(store)).toBeNull();
    mem.set("kaczy.lastSeen.v1", JSON.stringify({ at: "x", path: 1 }));
    expect(readLastSeen(store)).toBeNull();
  });
});
