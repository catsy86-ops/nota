import { afterEach, describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/types/note";
import { serveRpc, type RpcTransport } from "@/workers/rpc";
import type { NotePassages } from "./passages";
import {
  lookupMeaning, meaningStatus, setEmbedTransport, similarNotes, startMeaning, stopMeaning, subscribeMeaning, subscribeMeaningQueries, syncMeaning,
} from "./meaningIndex";
import { searchNotes, setMeaningRanker, setNoteSearchEngine } from "@/lib/searchNotes";

const note = (id: string, extra: Partial<Note> = {}): Note => ({
  id, title: id, content: `treść ${id}`, color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0,
  ...extra,
});

/** Para kanałów w pamięci (jak w rpc.test.ts). */
function pair(): { client: RpcTransport; server: RpcTransport } {
  const a = new Set<(m: unknown) => void>();
  const b = new Set<(m: unknown) => void>();
  const mk = (mine: Set<(m: unknown) => void>, peer: Set<(m: unknown) => void>): RpcTransport => ({
    send: (m) => queueMicrotask(() => peer.forEach((l) => l(structuredClone(m)))),
    onMessage: (l) => { mine.add(l); return () => mine.delete(l); },
    close: () => undefined,
  });
  return { client: mk(a, b), server: mk(b, a) };
}

/** Udawany Worker: zapamiętuje, co dostał do osadzenia i co usunięto. */
function fakeWorker(initial: [string, string][] = [], opts: { failIndex?: () => boolean } = {}) {
  const indexed = new Map<string, NotePassages>(initial.map(([id, fp]) => [id, { id, fp, passages: [] }]));
  const removed: string[] = [];
  const seenPassages: string[] = [];
  const handlers = {
    init: async () => [...indexed].map(([id, p]) => [id, p.fp] as [string, string]),
    index: async (items: NotePassages[]) => { if (opts.failIndex?.()) throw new Error("brak pamięci"); for (const it of items) { indexed.set(it.id, it); seenPassages.push(...it.passages); } return 10 * items.length; },
    remove: async (ids: string[]) => { for (const id of ids) { indexed.delete(id); removed.push(id); } },
    query: async (text: string) => [...indexed.keys()].filter((id) => text.includes("grzejnik") ? id === "c" : true).map((id) => ({ id, score: 0.9 })),
    similar: async (id: string) => [...indexed.keys()].filter((x) => x !== id).map((x) => ({ id: x, score: 0.85 })),
  };
  setEmbedTransport(() => {
    const p = pair();
    serveRpc(handlers, p.server);
    return p.client;
  });
  return { indexed, removed, seenPassages };
}

afterEach(() => {
  stopMeaning();
  setMeaningRanker(null);
});

const settle = () => vi.waitFor(() => expect(meaningStatus().phase).toBe("ready"));

describe("meaningIndex", () => {
  it("indeksuje jawne notatki, pomija prywatne i z kosza; treść prywatna nie trafia do Workera", async () => {
    const w = fakeWorker();
    syncMeaning([note("a"), note("p", { locked: true, vault: "v1.x.y", title: "", content: "" }), note("t", { trashed: true, content: "kosz" }), note("b")]);
    await startMeaning();
    await settle();
    expect([...w.indexed.keys()].sort()).toEqual(["a", "b"]);
    expect(w.seenPassages.join(" ")).not.toContain("kosz");
    expect(meaningStatus()).toMatchObject({ done: 2, total: 2, phase: "ready" });
  });

  it("notatka, która stała się prywatna, od razu wypada z indeksu", async () => {
    const w = fakeWorker([["a", "stary"]]);
    syncMeaning([note("a")]);
    await startMeaning();
    await settle();
    syncMeaning([note("a", { locked: true, title: "", content: "" })]);
    await vi.waitFor(() => expect(w.removed).toContain("a"));
    expect(w.indexed.has("a")).toBe(false);
  });

  it("nie liczy ponownie notatek o tym samym odcisku", async () => {
    const first = fakeWorker();
    syncMeaning([note("a")]);
    await startMeaning();
    await settle();
    const fp = first.indexed.get("a")!.fp;
    stopMeaning();
    const w = fakeWorker([["a", fp]]);
    syncMeaning([note("a")]);
    await startMeaning();
    await settle();
    expect(w.seenPassages).toEqual([]);
  });

  it("lookupMeaning: najpierw null, potem wynik z pamięci i powiadomienie", async () => {
    fakeWorker();
    syncMeaning([note("a"), note("c")]);
    await startMeaning();
    await settle();
    const ping = vi.fn();
    const off = subscribeMeaningQueries(ping);
    expect(lookupMeaning("grzejnik")).toBeNull();
    await vi.waitFor(() => expect(lookupMeaning("grzejnik")).toEqual(["c"]));
    expect(ping).toHaveBeenCalled();
    expect(lookupMeaning("ab")).toBeNull(); // za krótkie
    off();
    expect(await similarNotes("a")).toEqual([{ id: "c", score: 0.85 }]);
  });

  it("wynik z poprzedniego uruchomienia (po stopMeaning) nie nadpisuje stanu nowego", async () => {
    fakeWorker();
    syncMeaning([note("a")]);
    const first = startMeaning();
    stopMeaning();
    await first.catch(() => undefined);
    expect(meaningStatus().phase).toBe("off");
    const status = vi.fn();
    const off = subscribeMeaning(status);
    await startMeaning();
    await settle();
    off();
    expect(meaningStatus().error).toBeUndefined();
  });

  it("zatrzymanie i ponowne uruchomienie w trakcie indeksu: stara pętla nie zjada kolejki nowej", async () => {
    const w = fakeWorker();
    syncMeaning(Array.from({ length: 10 }, (_, i) => note(`n${i}`)));
    await startMeaning();
    stopMeaning();
    await startMeaning();
    await settle();
    expect(w.indexed.size).toBe(10);
    expect(meaningStatus()).toMatchObject({ done: 10, total: 10 });
  });

  it("błąd Workera przy indeksie: stan „error”, a ponowne startMeaning zaczyna od nowa", async () => {
    let fail = true;
    const w = fakeWorker([], { failIndex: () => fail });
    syncMeaning([note("a"), note("b")]);
    await startMeaning();
    await vi.waitFor(() => expect(meaningStatus().phase).toBe("error"));
    expect(meaningStatus().error).toContain("brak pamięci");
    fail = false;
    await startMeaning();
    await settle();
    expect([...w.indexed.keys()].sort()).toEqual(["a", "b"]);
  });

  it("searchNotes łączy słowa i znaczenie (RRF) tylko przy `meaning`", async () => {
    setNoteSearchEngine(null);
    const notes = [note("a", { title: "Grzejnik łazienka", content: "" }), note("b", { title: "Zakupy" }), note("c", { title: "Kaloryfer", content: "odpowietrzanie" }), note("p", { locked: true, title: "" })];
    setMeaningRanker({ lookup: (q) => (q === "grzejnik" ? ["c", "p"] : null), subscribe: () => () => undefined });
    expect(searchNotes(notes, "grzejnik").map((n) => n.id)).toEqual(["a"]);
    await vi.waitFor(() => expect(searchNotes(notes, "grzejnik", { meaning: true }).map((n) => n.id)).toEqual(["a", "c"]));
    // Prywatna (zablokowana) notatka nie wraca przez ranking znaczeniowy.
    expect(searchNotes(notes, "grzejnik", { meaning: true }).some((n) => n.id === "p")).toBe(false);
  });
});
