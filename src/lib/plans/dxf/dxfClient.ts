import { imageStore } from "@/lib/imageStore";
import { createRpcClient, workerTransport, type RpcClient } from "@/workers/rpc";
import type { DxfHandlers } from "@/workers/dxfHandlers";
import { PLAN_DXF_BYTES_MAX, type DxfSource } from "../model";
import { sniffVector, VECTOR_HEAD_BYTES } from "../vectorSniff";
import type { DxfResult } from "./parse";
import { dropVectors, getVectors, putVectors } from "./vectorCache";

/**
 * Klient Workera DXF (plan końcowy P6, Fala 0.3): parsowanie z postępem, przerwaniem (`signal` zamyka worker) i limitem
 * czasu (po nim też); pamięć wyników na czas sesji (2 ostatnie pliki) — edytor, kafle, tekst i przyciąganie biorą ten
 * sam wynik — a pod nią pamięć na urządzeniu (`vectorCache.ts`, IndexedDB), żeby po przeładowaniu nie parsować od nowa.
 */
const PARSE_TIMEOUT_MS = 60_000;
/** Bez Workerów (jsdom) albo gdy się nie uruchomi — w wątku, ale tylko mały plik. */
const MAIN_THREAD_BYTES_MAX = 2 * 1024 * 1024;
const CACHE_MAX = 2;

let client: RpcClient<DxfHandlers> | null = null;
const cache = new Map<string, Promise<DxfResult | null>>();

function getClient(): RpcClient<DxfHandlers> {
  client ??= createRpcClient<DxfHandlers>(
    () => workerTransport(new Worker(new URL("../../../workers/dxf.worker.ts", import.meta.url), { type: "module" })),
    { idleMs: 20_000 },
  );
  return client;
}

export function cancelDxf(): void {
  client?.dispose();
  client = null;
}

export interface ParseOptions {
  /** Przerwanie: worker jest zamykany od razu, obietnica kończy się `AbortError`. */
  signal?: AbortSignal;
  /** Postęp 0–1 z Workera. */
  onProgress?: (done: number) => void;
}

const aborted = () => new DOMException("Przerwano wczytywanie", "AbortError");

/** Parsuje bajty DXF (tekstowego); `Error("timeout")` po limicie czasu, `AbortError` po `signal`. */
export async function parseDxfBytes(bytes: Uint8Array, { signal, onProgress }: ParseOptions = {}): Promise<DxfResult> {
  if (signal?.aborted) throw aborted();
  const local = async () => (await import("@/workers/dxfHandlers")).dxfHandlers.parse.call(undefined, bytes);
  if (typeof Worker === "undefined") return local();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      onProgress ? getClient().callWithProgress("parse", onProgress, bytes) : getClient().call("parse", bytes),
      new Promise<never>((_, reject) => {
        // Najpierw własny błąd, potem zamknięcie Workera — inaczej wyścig wygrałoby „Worker zamknięty” z `dispose`.
        timer = setTimeout(() => { reject(new Error("timeout")); cancelDxf(); }, PARSE_TIMEOUT_MS);
        // Parser jest synchroniczny w Workerze — przerwać go można tylko zamykając Worker.
        onAbort = () => { reject(aborted()); cancelDxf(); };
        signal?.addEventListener("abort", onAbort, { once: true });
      }),
    ]);
  } catch (e) {
    if (signal?.aborted || (e as Error).message === "timeout" || bytes.length > MAIN_THREAD_BYTES_MAX) throw e;
    return local();
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener("abort", onAbort);
  }
}

/** Zasięg rysunku zgodny z analizą — inaczej kafle nie trafią w raster. */
function fits(r: DxfResult, source: DxfSource): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-4);
  return near(r.minX, source.minX) && near(r.minY, source.minY) && near(r.maxX - r.minX, source.w) && near(r.maxY - r.minY, source.h);
}

/**
 * Rysunek źródła analizy z magazynu (z pamięci sesji). Źródło przychodzi z danych synchronizacji, więc przed
 * parsowaniem: rozmiar w limicie i nagłówek DXF tekstowego. `null` — pliku nie ma na urządzeniu albo jest niezgodny.
 */
export function loadDxfSource(source: DxfSource): Promise<DxfResult | null> {
  let p = cache.get(source.ref);
  if (!p) {
    p = (async () => {
      // Plik musi być na urządzeniu także przy trafieniu w pamięć — bez niego analiza nie ma źródła. Sama obecność
      // (lista kluczy), bez czytania do 80 MB bajtów, gdy rysunek jest już w pamięci.
      await imageStore.load();
      if (!imageStore.has(source.ref)) return null;
      const kept = await getVectors(source.ref);
      if (kept && fits(kept, source)) return kept;
      if (kept) void dropVectors(source.ref);
      const rec = await imageStore.get(source.ref);
      if (!rec || rec.bytes.byteLength > PLAN_DXF_BYTES_MAX) return null;
      const bytes = new Uint8Array(rec.bytes);
      if (sniffVector(bytes.subarray(0, VECTOR_HEAD_BYTES)) !== "dxf") return null;
      const r = await parseDxfBytes(bytes);
      if (!fits(r, source)) return null;
      void putVectors(source.ref, r);
      return r;
    })().catch(() => null);
    cache.set(source.ref, p);
    void p.then((r) => { if (!r) cache.delete(source.ref); });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return p;
}
