const SEP = "\u0001";

/** Pozycja mapy: klucz pocięty na części (`rodzaj`, `budowa`, `id`) i surowa wartość. */
export type SiteItem = readonly [parts: readonly string[], value: unknown];

/** Tyle z `Y.Map`, ile potrzeba — bez importu `yjs` (dostęp do Yjs tylko w warstwach `y*.ts`, reguła ESLint). */
interface MapLike {
  entries(): Iterable<[string, unknown]>;
  observe(cb: (ev: { keysChanged: ReadonlySet<string> }) => void): void;
}

/**
 * Projekcja mapy z kluczami `rodzaj␁budowa␁…` liczona na budowę (2.8): po zmianie czyta od nowa tylko budowy, których
 * dotyczy zdarzenie Yjs, a pozostałe oddają ten sam obiekt. Zdarzenie obejmuje też zmiany z innego urządzenia, kopię
 * i „Cofnij”. `build` zwraca `undefined`, gdy budowa nie ma ani jednej poprawnej pozycji.
 */
export function createSiteSnapshot<T>(map: MapLike, build: (items: readonly SiteItem[]) => T | undefined) {
  const ready = new Map<string, T | undefined>();
  let snapshot: ReadonlyMap<string, T> | null = null;
  const listeners = new Set<() => void>();
  map.observe((ev) => {
    // `keysChanged`, nie `changes.keys`: to drugie pomija klucz dodany i usunięty w jednej transakcji.
    for (const k of ev.keysChanged) ready.delete(k.split(SEP, 2)[1]);
    snapshot = null;
    listeners.forEach((l) => l());
  });

  /** Wszystkie budowy; ta sama mapa do następnej zmiany. */
  function all(): ReadonlyMap<string, T> {
    if (snapshot) return snapshot;
    // Budowy w kolejności kluczy mapy — zrzut do kopii wygląda jak liczony od zera.
    const items = new Map<string, SiteItem[]>();
    for (const [k, value] of map.entries()) {
      const parts = k.split(SEP);
      const site = parts[1];
      if (!site) continue;
      let list = items.get(site);
      if (!list) items.set(site, list = []);
      if (!ready.has(site)) list.push([parts, value]);
    }
    const out = new Map<string, T>();
    for (const [site, list] of items) {
      if (!ready.has(site)) ready.set(site, build(list));
      const value = ready.get(site);
      if (value !== undefined) out.set(site, value);
    }
    snapshot = out;
    return out;
  }

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  return { all, subscribe };
}
