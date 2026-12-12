import { endpointFetch, sameOriginFetch } from "@/lib/net/endpoints";
import { EMBED_DB, MODEL_CACHE, MODEL_FILES, MODEL_TOTAL_BYTES, type ModelFile } from "@/lib/ai/model";

/**
 * Faza 9: model w Cache Storage. Pobranie tylko po zgodzie (przycisk w Ustawieniach), z postępem, SHA-256
 * i przerwaniem. Plik trafia do cache dopiero po sprawdzeniu — przerwane pobranie niczego nie zostawia,
 * a kolejna próba pomija pliki, które już są. Odczyt (Worker) bierze bajty prosto z cache, bez sieci.
 */

export interface DownloadProgress {
  loaded: number;
  total: number;
}

function cachesApi(): CacheStorage {
  if (typeof caches === "undefined") throw new Error("Ta przeglądarka nie ma pamięci podręcznej (Cache Storage).");
  return caches;
}

export async function hex256(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** `true`, gdy wszystkie pliki modelu są w cache. */
export async function isModelReady(): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    if (!(await caches.has(MODEL_CACHE))) return false;
    const c = await caches.open(MODEL_CACHE);
    for (const f of MODEL_FILES) if (!(await c.match(f.url))) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchChecked(f: ModelFile, onBytes: (n: number) => void, signal?: AbortSignal): Promise<ArrayBuffer> {
  // Model i tokenizer z Hugging Face (`endpointFetch`: tylko https), silnik WASM z paczki aplikacji. Bez odsyłacza.
  const init: RequestInit = { signal, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" };
  const res = await (f.origin === "hf" ? endpointFetch(f.url, init) : sameOriginFetch(f.url, init));
  if (!res.ok) throw new Error(`Serwer modelu odpowiedział ${res.status}.`);
  let buf: ArrayBuffer;
  if (res.body) {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      onBytes(value.length);
      if (got > f.bytes * 1.01 + 1024) throw new Error("Plik modelu ma inny rozmiar niż oczekiwany.");
    }
    const all = new Uint8Array(got);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    parts.length = 0; // telefon: nie trzymać dwóch kopii 118 MB naraz
    buf = all.buffer;
  } else {
    buf = await res.arrayBuffer();
    onBytes(buf.byteLength);
  }
  if (buf.byteLength !== f.bytes || (await hex256(buf)) !== f.sha256) throw new Error("Plik modelu nie zgadza się z sumą kontrolną — pobranie przerwane.");
  return buf;
}

/** Pobiera brakujące pliki modelu. Rzuca przy błędzie sieci, złej sumie albo przerwaniu (`AbortError`). */
export async function downloadModel(onProgress: (p: DownloadProgress) => void, signal?: AbortSignal): Promise<void> {
  const c = await cachesApi().open(MODEL_CACHE);
  let loaded = 0;
  const report = () => onProgress({ loaded: Math.min(loaded, MODEL_TOTAL_BYTES), total: MODEL_TOTAL_BYTES });
  for (const f of MODEL_FILES) {
    if (await c.match(f.url)) { loaded += f.bytes; report(); continue; }
    const start = loaded;
    const buf = await fetchChecked(f, (n) => { loaded += n; report(); }, signal);
    loaded = start + f.bytes;
    report();
    await c.put(f.url, new Response(buf, { headers: { "content-type": "application/octet-stream", "content-length": String(buf.byteLength) } }));
  }
}

/** Usuwa model z urządzenia (cały cache i stare cache po zmianie rewizji). */
export async function deleteModel(): Promise<void> {
  if (typeof caches === "undefined") return;
  for (const name of await caches.keys()) if (name.startsWith("notki-ai-")) await caches.delete(name);
}

/**
 * Kasuje osadzenia bez Workera i modelu (wyłączenie flagi, „Usuń model”): wektory da się częściowo odwrócić do
 * tekstu, więc nie zostają po funkcji — także osadzenia notatek, które później stały się prywatne.
 */
export function deleteEmbeddings(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") { resolve(); return; }
    const req = indexedDB.deleteDatabase(EMBED_DB);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

/** Czy na urządzeniu leży baza osadzeń (bez jej otwierania i tworzenia). */
export async function hasEmbeddings(): Promise<boolean> {
  if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return false;
  try { return (await indexedDB.databases()).some((d) => d.name === EMBED_DB); } catch { return false; }
}

/** Bajty pliku modelu z cache (Worker). */
export async function readModelFile(key: ModelFile["key"]): Promise<ArrayBuffer> {
  const f = MODEL_FILES.find((x) => x.key === key)!;
  const res = await (await cachesApi().open(MODEL_CACHE)).match(f.url);
  if (!res) throw new Error("Model nie jest pobrany.");
  return res.arrayBuffer();
}
