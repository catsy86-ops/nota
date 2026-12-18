import { clear, createStore } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDB } from "@/lib/storage/names";
import { parseDxf } from "./parse";
import { dropVectors, getVectors, putVectors, VECTOR_CACHE_MAX } from "./vectorCache";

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

describe("pamięć rysunków DXF w IndexedDB (Fala 0.3)", () => {
  it("zapis i odczyt z odcinkami jako Float32Array; usunięcie", async () => {
    const r = parseDxf(LINE_DXF);
    await putVectors("ref-a", r);
    const back = await getVectors("ref-a");
    // Bez `toBeInstanceOf`: fake-indexeddb klonuje w kontekście Node, nie jsdom.
    expect(Object.prototype.toString.call(back?.segs[0])).toBe("[object Float32Array]");
    expect(Array.from(back!.segs[0])).toEqual(Array.from(r.segs[0]));
    expect(back?.maxX).toBe(r.maxX);
    await dropVectors("ref-a");
    expect(await getVectors("ref-a")).toBeNull();
  });

  it("LRU: ponad limit wypada najdawniej używany, a odczyt odświeża kolejność", async () => {
    const r = parseDxf(LINE_DXF);
    for (let i = 0; i < VECTOR_CACHE_MAX; i++) {
      await putVectors(`lru-${i}`, r);
      await new Promise((res) => setTimeout(res, 2));
    }
    // Odczyt najstarszego — teraz najświeższy.
    expect(await getVectors("lru-0")).not.toBeNull();
    await new Promise((res) => setTimeout(res, 20));
    await putVectors("lru-new", r);
    expect(await getVectors("lru-0")).not.toBeNull();
    expect(await getVectors("lru-1")).toBeNull();
    expect(await getVectors("lru-new")).not.toBeNull();
  });

  it("wpis w obcym kształcie jest pomijany", async () => {
    const { set } = await import("idb-keyval");
    await set("ref-bad", { v: 1, r: { layers: [], segs: [[1, 2, 3, 4]] } }, createStore(IDB.planVectors, "vectors"));
    expect(await getVectors("ref-bad")).toBeNull();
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
