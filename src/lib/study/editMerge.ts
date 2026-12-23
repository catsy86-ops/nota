import type { JournalEntry } from "./journalEntry";

/** JSON z posortowanymi kluczami — porównanie wartości niezależne od kolejności pól obiektu. */
export function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
    : x));
}

/** Listy wpisu scalane po pozycjach: klucz pozycji (zdjęcie, nagranie, kształtka albo rura po nazwie, odhaczony punkt). */
const LIST_KEYS: Readonly<Record<string, (x: unknown) => string>> = {
  images: String, after: String, checked: String,
  recordings: (x) => String((x as { hash?: unknown }).hash),
  fittings: (x) => String((x as { name?: unknown }).name), pipes: (x) => String((x as { name?: unknown }).name),
};
/** Słowniki per zdjęcie (podpisy, oryginały rysunków, wymiary) — ta sama zasada na klucz. */
const MAP_KEYS = new Set(["captions", "drawnFrom", "dimensions"]);

/** Trójstronne scalenie słownika: klucz nietknięty w arkuszu zostaje taki, jaki jest teraz; zmieniony wygrywa. */
function mergeKeyed(b: ReadonlyMap<string, unknown>, m: ReadonlyMap<string, unknown>, c: ReadonlyMap<string, unknown>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  // Kolejność z arkusza, a na końcu to, co doszło na drugim urządzeniu.
  for (const k of new Set([...m.keys(), ...c.keys()])) {
    const v = stable(m.get(k)) === stable(b.get(k)) ? c.get(k) : m.get(k);
    if (v !== undefined) out.set(k, v);
  }
  return out;
}

/** Obie strony zmieniły to samo pole: listy i słowniki scalamy po pozycjach, przy zwykłym polu wygrywa arkusz. */
function mergeBoth(field: string, b: unknown, m: unknown, c: unknown): unknown {
  const keyOf = LIST_KEYS[field];
  if (keyOf) {
    // Ta sama nazwa drugi raz na liście to osobna pozycja.
    const map = (v: unknown) => {
      const out = new Map<string, unknown>();
      for (const x of (Array.isArray(v) ? v : []) as unknown[]) { let k = keyOf(x); while (out.has(k)) k += "\u0001"; out.set(k, x); }
      return out;
    };
    const list = [...mergeKeyed(map(b), map(m), map(c)).values()];
    return list.length || m !== undefined ? list : undefined;
  }
  if (MAP_KEYS.has(field)) {
    const map = (v: unknown) => new Map(Object.entries((v ?? {}) as Record<string, unknown>));
    const merged = mergeKeyed(map(b), map(m), map(c));
    return merged.size ? Object.fromEntries(merged) : undefined;
  }
  return m;
}

/**
 * Scalanie edycji wpisu (W4): `base` — wpis w chwili otwarcia arkusza, `mine` — to, co wyszło z formularza,
 * `current` — wpis w dokumencie teraz (mógł się zmienić na drugim telefonie, gdy arkusz był otwarty). Pole, którego
 * użytkownik nie ruszył (`mine` = `base`), zostaje takie, jakie jest teraz; pole zmienione w arkuszu wygrywa, a listy (zdjęcia, nagrania, kształtki, rury) zmienione
 * po obu stronach scalają się po pozycjach — zdjęcie dodane na drugim telefonie nie ginie (B3 audytu 2026-12-23).
 * Bez `base` (stare ścieżki) działa jak dotąd: wygrywa formularz.
 */
export function mergeEdit(base: JournalEntry | undefined, mine: JournalEntry, current: JournalEntry | undefined): JournalEntry {
  if (!base || !current) return mine;
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(mine), ...Object.keys(base), ...Object.keys(current)]);
  const b = base as unknown as Record<string, unknown>;
  const m = mine as unknown as Record<string, unknown>;
  const c = current as unknown as Record<string, unknown>;
  for (const k of keys) {
    const v = stable(m[k]) === stable(b[k]) ? c[k] : stable(c[k]) === stable(b[k]) ? m[k] : mergeBoth(k, b[k], m[k], c[k]);
    if (v !== undefined) out[k] = v;
  }
  out.id = mine.id;
  return out as unknown as JournalEntry;
}
