import { beforeEach, describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import type { Folder, Note } from "@/lib/types/note";

// Z-16.2 (`docs-zrobione/plan-dane-lokalne.md` §2.2): wymiana notatek porcjami, każdy stan pośredni to nadzbiór.

const note = (id: string, title = id, folderId: string | null = null): Note => ({
  id, title, content: `treść ${id}`, color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: ["kopia"], reminder: null, priority: "none", images: [], checklist: [], folderId, order: 0, createdAt: 1, updatedAt: 1,
});
const folder: Folder = { id: "f1", name: "Z kopii", color: "default", emoji: null, parentId: null, order: 0, createdAt: 1, updatedAt: 1 };
const ids = () => yjsStore.projectNotes().map((n) => n.id).sort();

beforeEach(async () => {
  await yjsStore.ready();
  await yjsStore.resetForTests();
  await yjsStore.ready();
});

describe("replaceAllChunked (Z-16.2)", () => {
  it("wynik końcowy jak replaceAll: te same notatki, foldery, etykiety", async () => {
    const backup = Array.from({ length: 60 }, (_, i) => note(`k${i}`, `Kopia ${i}`, i % 2 ? "f1" : null));
    yjsStore.upsertNote(note("stara"));
    yjsStore.addLabel("stara-etykieta");
    let calls = 0;
    await yjsStore.replaceAllChunked(backup, [folder], ["kopia"], [], { budgetMs: 0, onProgress: () => { calls++; } });
    const chunked = { notes: yjsStore.projectNotes().map((n) => [n.id, n.title, n.folderId]).sort(), folders: yjsStore.projectFolders(), labels: yjsStore.projectLabels() };
    expect(calls).toBeGreaterThan(1);

    await yjsStore.resetForTests();
    await yjsStore.ready();
    yjsStore.upsertNote(note("stara"));
    yjsStore.replaceAll(backup, [folder], ["kopia"], []);
    expect(chunked).toEqual({ notes: yjsStore.projectNotes().map((n) => [n.id, n.title, n.folderId]).sort(), folders: yjsStore.projectFolders(), labels: yjsStore.projectLabels() });
  });

  it("przerwanie po kilku porcjach: nadzbiór, nic nie usunięte; ponowny import kończy wymianę", async () => {
    yjsStore.upsertNote(note("stara"));
    const backup = Array.from({ length: 40 }, (_, i) => note(`k${i}`));
    const ctrl = new AbortController();
    await expect(yjsStore.replaceAllChunked(backup, [], ["kopia"], [], {
      budgetMs: 0, signal: ctrl.signal, onProgress: (done) => { if (done >= 5) ctrl.abort(); },
    })).rejects.toThrow("Przerwano");
    const mid = ids();
    expect(mid).toContain("stara");
    expect(mid.length).toBeGreaterThan(1);
    expect(mid.length).toBeLessThan(41);

    await yjsStore.replaceAllChunked(backup, [], ["kopia"], [], { budgetMs: 0 });
    expect(ids()).toEqual(backup.map((n) => n.id).sort());
  });

  it("przerwanie oddaje dawną treść notatkom, które były już podmienione", async () => {
    yjsStore.upsertNote({ ...note("k0", "Nowsza"), content: "dopisane wczoraj" });
    const ctrl = new AbortController();
    await expect(yjsStore.replaceAllChunked(Array.from({ length: 30 }, (_, i) => note(`k${i}`)), [], [], [], {
      budgetMs: 0, signal: ctrl.signal, onProgress: (done) => { if (done >= 5) ctrl.abort(); },
    })).rejects.toThrow("Przerwano");
    expect(yjsStore.projectNotes().find((n) => n.id === "k0")).toMatchObject({ title: "Nowsza", content: "dopisane wczoraj" });
  });

  it("notatka dodana w trakcie wymiany zostaje", async () => {
    yjsStore.upsertNote(note("stara"));
    const backup = Array.from({ length: 20 }, (_, i) => note(`k${i}`));
    let added = false;
    await yjsStore.replaceAllChunked(backup, [], [], [], {
      budgetMs: 0,
      onProgress: () => { if (!added) { added = true; yjsStore.upsertNote(note("w-trakcie")); } },
    });
    expect(ids()).toEqual([...backup.map((n) => n.id), "w-trakcie"].sort());
  });

  it("`final` wykonuje się w transakcji końcowej, razem z usunięciem starych notatek", async () => {
    yjsStore.upsertNote(note("stara"));
    let seenOld: boolean | null = null;
    await yjsStore.replaceAllChunked([note("k1")], [], [], [], {
      final: () => { seenOld = yjsStore.notesMap.has("stara"); },
    });
    expect(seenOld).toBe(true);
    expect(ids()).toEqual(["k1"]);
  });

  it("flaga „wymiana w toku” przez cały import; koniec ogłaszany raz, też po przerwaniu", async () => {
    let ends = 0;
    const off = yjsStore.onBulkWriteEnd(() => { ends++; });
    try {
      const during: boolean[] = [];
      await yjsStore.replaceAllChunked(Array.from({ length: 10 }, (_, i) => note(`k${i}`)), [], [], [], {
        budgetMs: 0, onProgress: () => { during.push(yjsStore.isBulkWriting()); },
      });
      expect(during.length).toBeGreaterThan(1);
      expect(during.every(Boolean)).toBe(true);
      expect(yjsStore.isBulkWriting()).toBe(false);
      expect(ends).toBe(1);

      const ctrl = new AbortController();
      await expect(yjsStore.replaceAllChunked([note("a"), note("b"), note("c")], [], [], [], {
        budgetMs: 0, signal: ctrl.signal, onProgress: () => ctrl.abort(),
      })).rejects.toThrow("Przerwano");
      expect(yjsStore.isBulkWriting()).toBe(false);
      expect(ends).toBe(2);
    } finally {
      off();
    }
  });

  it("budżet obejmuje zamknięcie transakcji: przy kosztownym obserwatorze porcje maleją", async () => {
    const backup = Array.from({ length: 600 }, (_, i) => note(`k${i}`));
    const sizes: number[] = [];
    let last = 0;
    // Obserwator kosztujący ok. 2 ms na notatkę w porcji — kolejne porcje muszą zmaleć.
    const slow = (events: Array<{ changes: { keys: Map<string, unknown> } }>) => {
      const n = events.reduce((s, e) => s + e.changes.keys.size, 0);
      const end = performance.now() + 2 * n;
      while (performance.now() < end) { /* koszt obserwatora */ }
    };
    yjsStore.notesMap.observeDeep(slow as never);
    try {
      await yjsStore.replaceAllChunked(backup, [], [], [], {
        budgetMs: 20, onProgress: (done) => { sizes.push(done - last); last = done; },
      });
    } finally {
      yjsStore.notesMap.unobserveDeep(slow as never);
    }
    // Pierwsza porcja zgaduje (koszt obserwatora przychodzi dopiero przy zamknięciu transakcji), kolejne mają wyraźnie
    // zmaleć. Bezwzględny próg (≤ 12) był zależny od maszyny: dolna granica czasu wstawiania (1 ms) daje na szybkim
    // komputerze ok. 28 notatek, a pod pokryciem v8 w CI pojedyncze porcje skakały do 16–29. Przy 200 notatkach lokalnie
    // były tylko dwie porcje, więc `Math.max()` z pustej listy przechodził bez sprawdzenia.
    const [first, ...rest] = sizes;
    const later = rest.slice(1).sort((a, b) => a - b);
    expect(later.length).toBeGreaterThanOrEqual(5);
    // Próg 1/2, nie 1/3: w pełnym `vitest run` (równoległe pliki) pomiar czasu pierwszej porcji też bywa zawyżony
    // i mediana wychodziła tuż nad 1/3 (TODO 29.11). Przy kosztownym obserwatorze spadek jest kilkukrotny, więc 1/2 dalej to sprawdza.
    // Na wolnym CI pierwsza porcja bywa od razu dobra (9 notatek) i nie ma z czego zmaleć, dlatego wystarczy też sam
    // rozmiar z budżetu: 20 ms / 2 ms na notatkę = 10.
    expect(later[Math.floor(later.length / 2)]).toBeLessThanOrEqual(Math.max(first / 2, 10));
    // Porcja dobierana z kosztu jednej notatki (Q-1, 2026-12-10): przy 2 ms na notatkę i budżecie 20 ms żadna
    // późniejsza porcja nie ma kilkudziesięciu notatek (dawny próg 1 ms wstawiania dawał do ~120 i ~250 ms).
    expect(later[later.length - 1]).toBeLessThanOrEqual(20);
    expect(ids()).toEqual(backup.map((n) => n.id).sort());
  });
});
