import { imageStore } from "@/lib/imageStore";
import { createRpcClient, workerTransport } from "@/workers/rpc";
import type { DxfHandlers } from "@/workers/dxfHandlers";
import { PLAN_DXF_BYTES_MAX, type DxfSource } from "../model";
import { sniffVector, VECTOR_HEAD_BYTES } from "../vectorSniff";
import type { DxfResult } from "./parse";
import { getVectors, putVectors } from "./vectorCache";

/**
 * Klient Workera DXF (plan końcowy P6, Fala 0.3): parsowanie z postępem, przerwaniem i limitem czasu — każde w osobnym
 * Workerze, więc „Anuluj” importu (zamknięcie Workera) nie przerywa parsowania, które w tym czasie robi edytor. Pamięć
 * wyników na czas sesji (2 ostatnie pliki) — edytor, kafle, tekst i przyciąganie biorą ten sam wynik — a pod nią pamięć
 * na urządzeniu (`vectorCache.ts`, IndexedDB), żeby po przeładowaniu nie parsować od nowa.
 */
const PARSE_TIMEOUT_MS = 60_000;
/** Bez Workerów (jsdom) albo gdy się nie uruchomi — w wątku, ale tylko mały plik. */
const MAIN_THREAD_BYTES_MAX = 2 * 1024 * 1024;
const CACHE_MAX = 2;

const cache = new Map<string, Promise<DxfResult | null>>();

export interface ParseOptions {
  /** Przerwanie: Worker jest zamykany od razu, obietnica kończy się `signal.reason` (`AbortError`). */
  signal?: AbortSignal;
  /** Postęp 0–1. */
  onProgress?: (done: number) => void;
}

/** Parsuje bajty DXF (tekstowego); `Error("timeout")` po limicie czasu, `signal.reason` po przerwaniu. */
export async function parseDxfBytes(bytes: Uint8Array, { signal, onProgress }: ParseOptions = {}): Promise<DxfResult> {
  signal?.throwIfAborted();
  const local = async () => (await import("@/workers/dxfHandlers")).dxfHandlers.parse.call({ progress: onProgress ?? (() => {}) }, bytes);
  if (typeof Worker === "undefined") return local();
  const client = createRpcClient<DxfHandlers>(() => workerTransport(new Worker(new URL("../../../workers/dxf.worker.ts", import.meta.url), { type: "module" })));
  // Parser jest synchroniczny w Workerze — przerwać go można tylko zamykając Worker; `dispose` odrzuca wywołanie przyczyną.
  const timer = setTimeout(() => client.dispose(new Error("timeout")), PARSE_TIMEOUT_MS);
  const onAbort = () => client.dispose(signal?.reason instanceof Error ? signal.reason : new DOMException("Przerwano", "AbortError"));
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await client.callWithProgress("parse", onProgress, bytes);
  } catch (e) {
    if (signal?.aborted || (e as Error).message === "timeout" || bytes.length > MAIN_THREAD_BYTES_MAX) throw e;
    return local();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    client.dispose();
  }
}

/** Zasięg rysunku zgodny z analizą — inaczej kafle nie trafią w raster. */
function fits(r: DxfResult, source: DxfSource): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-4);
  return near(r.minX, source.minX) && near(r.minY, source.minY) && near(r.maxX - r.minX, source.w) && near(r.maxY - r.minY, source.h);
}

function remember(ref: string, p: Promise<DxfResult | null>): void {
  cache.delete(ref);
  cache.set(ref, p);
  void p.then((r) => { if (!r && cache.get(ref) === p) cache.delete(ref); });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
}

/**
 * Świeżo sparsowany rysunek pliku `ref` (import): do pamięci sesji od razu — pierwsze otwarcie edytora nie czyta go z
 * IndexedDB ani nie parsuje — i do pamięci urządzenia w tle.
 */
export function rememberDxf(ref: string, r: DxfResult): void {
  remember(ref, Promise.resolve(r));
  void putVectors(ref, r);
}

/**
 * Rysunek źródła analizy z magazynu (z pamięci sesji). Źródło przychodzi z danych synchronizacji, więc przed
 * parsowaniem: rozmiar w limicie i nagłówek DXF tekstowego. `null` — pliku nie ma na urządzeniu albo jest niezgodny.
 */
export function loadDxfSource(source: DxfSource): Promise<DxfResult | null> {
  const known = cache.get(source.ref);
  // Pamięć sesji to wynik pliku (klucz = SHA-256), a analiza mogła mieć inny zasięg — sprawdzamy go przy każdym odczycie.
  if (known) return known.then((r) => (r && fits(r, source) ? r : null));
  const p = (async () => {
    // Plik musi być na urządzeniu także przy trafieniu w pamięć — bez niego analiza nie ma źródła. Sama obecność
    // (lista kluczy), bez czytania do 80 MB bajtów, gdy rysunek jest już w pamięci.
    await imageStore.load();
    if (!imageStore.has(source.ref)) return null;
    // Wpis z pamięci urządzenia to wynik tych samych bajtów — parsowanie od nowa dałoby to samo, więc bez drugiej próby.
    const kept = await getVectors(source.ref);
    if (kept) return kept;
    const rec = await imageStore.get(source.ref);
    if (!rec || rec.bytes.byteLength > PLAN_DXF_BYTES_MAX) return null;
    const bytes = new Uint8Array(rec.bytes);
    if (sniffVector(bytes.subarray(0, VECTOR_HEAD_BYTES)) !== "dxf") return null;
    const r = await parseDxfBytes(bytes);
    void putVectors(source.ref, r);
    return r;
  })().catch(() => null);
  remember(source.ref, p);
  return p.then((r) => (r && fits(r, source) ? r : null));
}
