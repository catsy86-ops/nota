/**
 * Współdzielenie struktury (P3.1): zwraca `next`, ale każdy fragment równy odpowiadającemu fragmentowi
 * `prev` podmienia na ten z `prev`. Całość równa → sam `prev`. Dzięki temu po zapisie jednego wpisu
 * pozostałe wpisy, karty budów i pola stanu mają te same referencje — selektory i `memo` widzą „bez zmian”.
 * Tylko dla danych jak z JSON-a (obiekty zwykłe, tablice, prymitywy).
 */
export function structuralShare<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return next;
  if (Array.isArray(next)) {
    if (!Array.isArray(prev)) return next;
    let same = prev.length === next.length;
    const out = next.map((v, i) => {
      const s = structuralShare(prev[i], v);
      if (s !== prev[i]) same = false;
      return s;
    });
    return (same ? prev : out) as T;
  }
  if (isPlain(next)) {
    if (!isPlain(prev)) return next;
    const keys = Object.keys(next);
    let same = keys.length === Object.keys(prev).length;
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      const s = structuralShare(prev[k], next[k]);
      if (s !== prev[k] || !(k in prev)) same = false;
      out[k] = s;
    }
    return (same ? prev : out) as T;
  }
  return next;
}

function isPlain(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object") return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
