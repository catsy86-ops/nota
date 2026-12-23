import type { Note } from "@/lib/types/note";
import { extractWikiLinks } from "@/lib/wikiLinks";

/** Pola notatki potrzebne do policzenia linków. */
export type LinkSource = Pick<Note, "id" | "title" | "content"> & { aliases?: string[]; locked?: boolean; trashed?: boolean };

/** Stan linków `[[…]]` w bazie: kto jest z kim połączony i kto ma link donikąd (N4). */
export interface LinkState {
  /** Notatki połączone z inną notatką w którąkolwiek stronę. */
  linked: ReadonlySet<string>;
  /** Notatki z linkiem do tytułu ani aliasu, którego nie ma. */
  dangling: ReadonlySet<string>;
}

/** Cele linków policzone raz na obiekt notatki (zmieniona notatka to nowy obiekt). */
const targetsCache = new WeakMap<LinkSource, string[]>();
function targetsOf(n: LinkSource): string[] {
  let t = targetsCache.get(n);
  if (!t) { t = extractWikiLinks(n.content); targetsCache.set(n, t); }
  return t;
}

/** Nazwa (małe litery) → id notatki: najpierw tytuły, potem aliasy, pierwsza wygrywa — jak `resolveWikiTarget`. */
export function linkTargetsByName(live: readonly Pick<Note, "id" | "title" | "aliases">[]): Map<string, string> {
  const byName = new Map<string, string>();
  const add = (name: string, id: string) => {
    const key = name.trim().toLowerCase();
    if (key && !byName.has(key)) byName.set(key, id);
  };
  for (const n of live) add(n.title, n.id);
  for (const n of live) for (const a of n.aliases ?? []) add(a, n.id);
  return byName;
}

const stateCache = new WeakMap<readonly LinkSource[], LinkState>();

/**
 * Stan linków dla tablicy notatek, policzony raz na tablicę.
 * Prywatne i z kosza nie tworzą linków ani nie są ich celem (jak w `useWikiLinkIndex`). Link do samej siebie nie łączy.
 */
export function linkStateOf(notes: readonly LinkSource[]): LinkState {
  const hit = stateCache.get(notes);
  if (hit) return hit;
  const live = notes.filter((n) => !n.locked && !n.trashed);
  const byName = linkTargetsByName(live);
  const linked = new Set<string>();
  const dangling = new Set<string>();
  for (const n of live) {
    for (const target of targetsOf(n)) {
      const id = byName.get(target);
      if (id === undefined) dangling.add(n.id);
      else if (id !== n.id) { linked.add(n.id); linked.add(id); }
    }
  }
  const state = { linked, dangling };
  stateCache.set(notes, state);
  return state;
}
