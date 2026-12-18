import { clear, createStore } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDB } from "@/lib/storage/names";
import { parseDxf } from "./parse";
import { imageStore } from "@/lib/imageStore";
import { getVectors, putVectors, VECTOR_CACHE_MAX } from "./vectorCache";

/** Najmniejszy DXF tekstowy: jedna linia 100 × 50 w warstwie „0”. */
const LINE_DXF = ["0", "SECTION", "2", "ENTITIES", "0", "LINE", "8", "0", "10", "0", "20", "0", "11", "100", "21", "50", "0", "ENDSEC", "0", "EOF"].join("\n");
const bytesOf = (text: string) => new TextEncoder().encode(text);

// Każdy test od pustej pamięci rysunków — LRU nie zależy od kolejności testów.
beforeEach(() => clear(createStore(IDB.planVectors, "vectors")));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("@/workers/dxfHandlers");
  vi.resetModules();
});

/** Plik w magazynie (rysunek żyje tylko tak długo jak jego plik) — treść bez znaczenia, liczy się klucz. */
const fileRef = (n: string) => imageStore.putBytes(bytesOf(`plik ${n}`), "application/dxf");
const tick = (ms = 3) => new Promise((res) => setTimeout(res, ms));

describe("pamięć rysunków DXF w IndexedDB (Fala 0.3)", () => {
  it("zapis i odczyt z odcinkami jako Float32Array", async () => {
    const r = parseDxf(LINE_DXF);
    const ref = await fileRef("a");
    await putVectors(ref, r);
    const back = await getVectors(ref);
    // Bez `toBeInstanceOf`: fake-indexeddb klonuje w kontekście Node, nie jsdom.
    expect(Object.prototype.toString.call(back?.segs[0])).toBe("[object Float32Array]");
    expect(Array.from(back!.segs[0])).toEqual(Array.from(r.segs[0]));
    expect(back?.maxX).toBe(r.maxX);
  });

  it("LRU: ponad limit wypada najdawniej używany, a odczyt odświeża kolejność", async () => {
    const r = parseDxf(LINE_DXF);
    const refs: string[] = [];
    for (let i = 0; i < VECTOR_CACHE_MAX; i++) {
      refs.push(await fileRef(`lru-${i}`));
      await putVectors(refs[i], r);
      await tick();
    }
    // Odczyt najstarszego — teraz najświeższy (znacznik idzie w tle).
    expect(await getVectors(refs[0])).not.toBeNull();
    await tick(30);
    await putVectors(await fileRef("lru-new"), r);
    expect(await getVectors(refs[0])).not.toBeNull();
    expect(await getVectors(refs[1])).toBeNull();
  });

  it("równoległe zapisy nie gubią sobie znaczników — żaden rysunek nie zostaje poza LRU", async () => {
    const r = parseDxf(LINE_DXF);
    const refs = await Promise.all(["x", "y", "z"].map(fileRef));
    await Promise.all(refs.map((ref) => putVectors(ref, r)));
    const { get, keys } = await import("idb-keyval");
    const store = createStore(IDB.planVectors, "vectors");
    const lru = (await get<Record<string, number>>("lru", store)) ?? {};
    expect(Object.keys(lru).sort()).toEqual([...refs].sort());
    expect((await keys(store)).length).toBe(refs.length + 1);
  });

  it("rysunek pliku, którego nie ma w magazynie (usunięta analiza), znika przy następnym zapisie", async () => {
    const r = parseDxf(LINE_DXF);
    await putVectors("sha-usunietego-pliku", r);
    await putVectors(await fileRef("zywy"), r);
    expect(await getVectors("sha-usunietego-pliku")).toBeNull();
  });

  it("wpis w obcym kształcie jest pomijany", async () => {
    const { set } = await import("idb-keyval");
    const ref = await fileRef("zly");
    await set(ref, { v: 1, r: { layers: [], segs: [[1, 2, 3, 4]] } }, createStore(IDB.planVectors, "vectors"));
    expect(await getVectors(ref)).toBeNull();
  });
});

describe("klient DXF: przerwanie i limit (Fala 0.3)", () => {
  it("przerwany przed startem — AbortError, bez parsowania", async () => {
    const { parseDxfBytes } = await import("./dxfClient");
    const abort = new AbortController();
    abort.abort();
    await expect(parseDxfBytes(bytesOf(LINE_DXF), { signal: abort.signal })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("„Anuluj” w trakcie parsowania zamyka Worker od razu (parser w Workerze jest synchroniczny)", async () => {
    const terminate = vi.fn();
    class StuckWorker {
      postMessage() { /* nigdy nie odpowie */ }
      addEventListener() {}
      removeEventListener() {}
      terminate = terminate;
    }
    vi.stubGlobal("Worker", StuckWorker);
    const { parseDxfBytes } = await import("./dxfClient");
    const abort = new AbortController();
    const p = parseDxfBytes(bytesOf(LINE_DXF), { signal: abort.signal, onProgress: () => {} });
    abort.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it("„Anuluj” importu nie przerywa parsowania, które w tym czasie robi edytor (osobne Workery)", async () => {
    const workers: { terminate: ReturnType<typeof vi.fn> }[] = [];
    class StuckWorker {
      terminate = vi.fn();
      constructor() { workers.push(this); }
      postMessage() {}
      addEventListener() {}
      removeEventListener() {}
    }
    vi.stubGlobal("Worker", StuckWorker);
    const { parseDxfBytes } = await import("./dxfClient");
    const editor = parseDxfBytes(bytesOf(LINE_DXF));
    const abort = new AbortController();
    const imported = parseDxfBytes(bytesOf(LINE_DXF), { signal: abort.signal });
    abort.abort();
    await expect(imported).rejects.toMatchObject({ name: "AbortError" });
    expect(workers).toHaveLength(2);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    expect(workers[1].terminate).toHaveBeenCalledTimes(1);
    void editor.catch(() => {});
  });

  it("rysunek z pamięci urządzenia: po przeładowaniu (nowe moduły) bez parsowania", async () => {
    const { imageStore } = await import("@/lib/imageStore");
    const bytes = bytesOf(LINE_DXF);
    const ref = await imageStore.putBytes(bytes, "application/dxf");
    const r = parseDxf(LINE_DXF);
    const source = { kind: "dxf" as const, ref, size: bytes.length, minX: r.minX, minY: r.minY, w: r.maxX - r.minX, h: r.maxY - r.minY, units: 0 };
    const first = await (await import("./dxfClient")).loadDxfSource(source);
    expect(first?.segs[0].length).toBe(4);
    // Zapis do pamięci idzie w tle — czekamy, aż wpis będzie.
    await vi.waitFor(async () => expect(await getVectors(ref)).not.toBeNull());

    vi.resetModules();
    const parse = vi.fn(() => { throw new Error("nie powinno parsować"); });
    vi.doMock("@/workers/dxfHandlers", () => ({ dxfHandlers: { parse } }));
    const again = await (await import("./dxfClient")).loadDxfSource(source);
    expect(again?.segs[0].length).toBe(4);
    expect(parse).not.toHaveBeenCalled();
  });
});

describe("postęp parsera (Fala 0.3)", () => {
  it("rośnie od 0 do najwyżej 0,9 przy dużym pliku", () => {
    const ents: string[] = [];
    for (let i = 0; i < 30_000; i++) ents.push("0", "LINE", "8", "0", "10", String(i), "20", "0", "11", String(i + 1), "21", "1");
    const text = ["0", "SECTION", "2", "ENTITIES", ...ents, "0", "ENDSEC", "0", "EOF"].join("\n");
    const seen: number[] = [];
    parseDxf(text, (d) => seen.push(d));
    expect(seen.length).toBeGreaterThan(1);
    expect(seen[0]).toBe(0);
    expect(seen.every((d, i) => d <= 0.9 && (i === 0 || d > seen[i - 1]))).toBe(true);
  });
});
