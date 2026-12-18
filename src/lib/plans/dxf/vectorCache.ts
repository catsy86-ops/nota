import { createStore, del, get, set, type UseStore } from "idb-keyval";
import { IDB } from "@/lib/storage/names";
import type { DxfResult } from "./parse";

/**
 * Pamięć sparsowanych rysunków DXF na urządzeniu (Fala 0.3, obietnica P6): po przeładowaniu edytor nie parsuje pliku od
 * nowa (duży DXF na telefonie to kilka sekund). Klucz to `ref` pliku w magazynie (SHA-256 bajtów), więc wpis nigdy się
 * nie przeterminowuje — wypada tylko z LRU. Pochodna danych: poza kopią i synchronizacją, brak = parsowanie od nowa.
 *
 * Wpis rysunku jest duży (odcinki to `Float32Array`), więc kolejność użycia leży osobno, pod kluczem `LRU_KEY` —
 * odczyt rysunku przepisuje tylko ten mały wpis.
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

async function touch(ref: string, drop?: boolean): Promise<string[]> {
  const lru = { ...((await get<Record<string, number>>(LRU_KEY, db())) ?? {}) };
  if (drop) delete lru[ref];
  else lru[ref] = Date.now();
  const keys = Object.keys(lru).sort((a, b) => lru[b] - lru[a]);
  const evicted = keys.slice(VECTOR_CACHE_MAX);
  for (const k of evicted) delete lru[k];
  await set(LRU_KEY, lru, db());
  return evicted;
}

/** Rysunek pliku `ref` albo `null` (brak, inny kształt, błąd bazy). */
export async function getVectors(ref: string): Promise<DxfResult | null> {
  try {
    const e = await get<Entry>(ref, db());
    if (!e || e.v !== ENTRY_V || !isResult(e.r)) return null;
    void touch(ref).catch(() => {});
    return e.r;
  } catch {
    return null;
  }
}

/** Zapis rysunku i wyrzucenie najdawniej używanych ponad `VECTOR_CACHE_MAX`. Błąd (np. brak miejsca) — po cichu. */
export async function putVectors(ref: string, r: DxfResult): Promise<void> {
  try {
    await set(ref, { v: ENTRY_V, r } satisfies Entry, db());
    const evicted = await touch(ref);
    await Promise.all(evicted.map((k) => del(k, db())));
  } catch {
    /* pamięć podręczna — bez niej parsowanie od nowa */
  }
}

/** Usunięcie wpisu (np. rysunek niezgodny z analizą). */
export async function dropVectors(ref: string): Promise<void> {
  try {
    await del(ref, db());
    await touch(ref, true);
  } catch {
    /* jak wyżej */
  }
}
