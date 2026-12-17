import { imageStore } from "@/lib/imageStore";
import { createRpcClient, workerTransport, type RpcClient } from "@/workers/rpc";
import type { DxfHandlers } from "@/workers/dxfHandlers";
import { PLAN_DXF_BYTES_MAX, type DxfSource } from "../model";
import { sniffVector, VECTOR_HEAD_BYTES } from "../vectorSniff";
import type { DxfResult } from "./parse";

/**
 * Klient Workera DXF (plan końcowy P6): parsowanie z limitem czasu (po nim worker jest zamykany) i pamięć podręczna
 * wyników na czas sesji (2 ostatnie pliki) — edytor, kafle, tekst i przyciąganie biorą ten sam wynik.
 */
const PARSE_TIMEOUT_MS = 30_000;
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

/** Parsuje bajty DXF (tekstowego); błąd `Error` z polskim komunikatem przy limicie czasu. */
export async function parseDxfBytes(bytes: Uint8Array): Promise<DxfResult> {
  const local = async () => (await import("@/workers/dxfHandlers")).dxfHandlers.parse(bytes);
  if (typeof Worker === "undefined") return local();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getClient().call("parse", bytes),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { cancelDxf(); reject(new Error("timeout")); }, PARSE_TIMEOUT_MS); }),
    ]);
  } catch (e) {
    if ((e as Error).message === "timeout" || bytes.length > MAIN_THREAD_BYTES_MAX) throw e;
    return local();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Rysunek źródła analizy z magazynu (z pamięci sesji). Źródło przychodzi z danych synchronizacji, więc przed
 * parsowaniem: rozmiar w limicie i nagłówek DXF tekstowego. `null` — pliku nie ma na urządzeniu albo jest niezgodny.
 */
export function loadDxfSource(source: DxfSource): Promise<DxfResult | null> {
  let p = cache.get(source.ref);
  if (!p) {
    p = (async () => {
      const rec = await imageStore.get(source.ref);
      if (!rec || rec.bytes.byteLength > PLAN_DXF_BYTES_MAX) return null;
      const bytes = new Uint8Array(rec.bytes);
      if (sniffVector(bytes.subarray(0, VECTOR_HEAD_BYTES)) !== "dxf") return null;
      const r = await parseDxfBytes(bytes);
      // Zasięg musi się zgadzać z analizą — inaczej kafle nie trafią w raster.
      const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-4);
      return near(r.minX, source.minX) && near(r.minY, source.minY) && near(r.maxX - r.minX, source.w) && near(r.maxY - r.minY, source.h) ? r : null;
    })().catch(() => null);
    cache.set(source.ref, p);
    void p.then((r) => { if (!r) cache.delete(source.ref); });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return p;
}
