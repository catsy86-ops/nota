import { createStore, get, promisifyRequest, type UseStore } from "idb-keyval";
import { imageStore } from "@/lib/imageStore";
import { IDB } from "@/lib/storage/names";
import type { DxfResult } from "./parse";

/**
 * Pamięć sparsowanych rysunków DXF na urządzeniu (Fala 0.3, obietnica P6): po przeładowaniu edytor nie parsuje pliku od
 * nowa (duży DXF na telefonie to kilka sekund). Klucz to `ref` pliku w magazynie (SHA-256 bajtów), więc wpis nigdy się
 * nie przeterminowuje — wypada tylko z LRU. Pochodna danych: poza kopią i synchronizacją, brak = parsowanie od nowa.
 *
 * Wpis rysunku jest duży (odcinki to `Float32Array`), więc kolejność użycia leży osobno, pod kluczem `LRU_KEY` —
 * odczyt rysunku przepisuje tylko ten mały wpis. Rysunek żyje najwyżej tak długo jak plik w magazynie (`touch`).
 */

/** Kształt wpisu — inny (starszy parser) jest pomijany i nadpisywany przy następnym parsowaniu. */
const ENTRY_V = 1;
/** Najwięcej rysunków; najdawniej otwierane wypadają. */
export const VECTOR_CACHE_MAX = 4;
const LRU_KEY = "lru";

interface Entry { v: number; r: DxfResult }

let store: UseStore | null = null;
const db = () => (store ??= createStore(IDB.planVectors, "vectors"));

const finite = (n: unknown) => typeof n === "number" && Number.isFinite(n);
/** Bez `instanceof`: tablica z IndexedDB bywa z innego kontekstu (inna globalna `Float32Array`). */
const isFloat32 = (a: unknown): a is Float32Array => Object.prototype.toString.call(a) === "[object Float32Array]";

/** Wpis z dysku tego urządzenia, ale mógł go zapisać starszy kod albo przerwany zapis — sprawdzamy kształt. */
function isResult(r: unknown): r is DxfResult {
  const x = r as DxfResult | null;
  return !!x && Array.isArray(x.layers) && Array.isArray(x.segs) && x.segs.length === x.layers.length
    && x.segs.every((s) => isFloat32(s) && s.length % 4 === 0)
    && Array.isArray(x.texts) && Array.isArray(x.inserts) && Array.isArray(x.warnings)
    && finite(x.minX) && finite(x.minY) && finite(x.maxX) && finite(x.maxY) && finite(x.insunits);
}

/**
 * Znacznik użycia `ref` i sprzątanie — w transakcji wołającego (jedna `readwrite` na zapis albo odczyt), więc dwa
 * równoległe zapisy nie gubią sobie znaczników ani nie kasują sobie świeżych rysunków (IndexedDB szereguje transakcje
 * na tym samym magazynie). Sprząta rysunki ponad limit, wpisy bez znacznika (np. przerwany zapis) i rysunki plików,
 * których nie ma już w magazynie (usunięta analiza, odśmiecony plik) — sparsowany rysunek nie żyje dłużej niż plik.
 * Wywołania zwrotne zamiast `await` — transakcja zostaje otwarta tylko, dopóki ma oczekujące żądania.
 */
function stampAndSweep(store: IDBObjectStore, ref: string): void {
  const lruReq = store.get(LRU_KEY);
  lruReq.onsuccess = () => {
    const lru: Record<string, number> = {};
    for (const [k, at] of Object.entries((lruReq.result ?? {}) as Record<string, number>)) if (imageStore.has(k)) lru[k] = at;
    lru[ref] = Date.now();
    const kept = Object.fromEntries(Object.entries(lru).sort((a, b) => b[1] - a[1]).slice(0, VECTOR_CACHE_MAX));
    store.put(kept, LRU_KEY);
    const keysReq = store.getAllKeys();
    keysReq.onsuccess = () => {
      for (const k of keysReq.result) if (k !== LRU_KEY && !(String(k) in kept)) store.delete(k);
    };
  };
}

/** Rysunek pliku `ref` albo `null` (brak, inny kształt, błąd bazy). */
export async function getVectors(ref: string): Promise<DxfResult | null> {
  try {
    const e = await get<Entry>(ref, db());
    if (!e || e.v !== ENTRY_V || !isResult(e.r)) return null;
    void imageStore.load()
      .then(() => db()("readwrite", (store) => { stampAndSweep(store, ref); return promisifyRequest(store.transaction); }))
      .catch(() => {});
    return e.r;
  } catch {
    return null;
  }
}

/** Zapis rysunku ze znacznikiem i sprzątaniem w jednej transakcji. Błąd (np. brak miejsca) — po cichu. */
export async function putVectors(ref: string, r: DxfResult): Promise<void> {
  try {
    await imageStore.load();
    await db()("readwrite", (store) => {
      store.put({ v: ENTRY_V, r } satisfies Entry, ref);
      stampAndSweep(store, ref);
      return promisifyRequest(store.transaction);
    });
  } catch {
    /* pamięć podręczna — bez niej parsowanie od nowa */
  }
}
