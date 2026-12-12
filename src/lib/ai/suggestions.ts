import { extractWikiLinks } from "@/lib/wikiLinks";
import type { Note } from "@/lib/types/note";
import type { Scored } from "@/lib/ai/vectors";

/**
 * Faza 9: podpowiedzi z sąsiadów znaczeniowych — czysta logika bez modelu.
 */

/** Od tego podobieństwa (środek notatki do najlepszego fragmentu drugiej) czytnik oznacza „podobna treść” (duplikat?). */
export const DUPLICATE_SCORE = 0.95;

/** Tytuły (małymi literami), do których treść już linkuje — liczone raz na treść, nie raz na wiersz listy. */
export function linkedTitles(content: string): Set<string> {
  return new Set(extractWikiLinks(content));
}

/** Dopisuje `[[tytuł]]` w nowym akapicie na końcu treści. */
export function appendWikiLink(content: string, title: string): string {
  const body = content.replace(/\s+$/, "");
  return `${body}${body ? "\n\n" : ""}[[${title.trim()}]]`;
}

export interface Suggestion {
  value: string;
  /** Suma podobieństw sąsiadów, którzy ją mają (głosowanie ważone). */
  weight: number;
}

/**
 * k najbliższych sąsiadów głosuje na etykiety i folder (Skrzynka): liczą się tylko opisane notatki, głos waży tyle,
 * ile podobieństwo. Wynik dopiero od dwóch zgodnych sąsiadów albo jednego bardzo bliskiego — bez LLM.
 */
export function voteFromNeighbours(
  neighbours: readonly Scored[],
  byId: ReadonlyMap<string, Pick<Note, "labels" | "folderId">>,
  { minScore = 0.8, strong = 0.9, limit = 3 } = {},
): { labels: Suggestion[]; folderId: string | null } {
  const labels = new Map<string, { w: number; n: number; best: number }>();
  const folders = new Map<string, { w: number; n: number; best: number }>();
  const add = (m: typeof labels, key: string, s: number) => {
    const cur = m.get(key) ?? { w: 0, n: 0, best: 0 };
    m.set(key, { w: cur.w + s, n: cur.n + 1, best: Math.max(cur.best, s) });
  };
  for (const h of neighbours) {
    if (h.score < minScore) continue;
    const n = byId.get(h.id);
    if (!n) continue;
    for (const l of new Set(n.labels)) add(labels, l, h.score);
    if (n.folderId) add(folders, n.folderId, h.score);
  }
  const ok = (v: { n: number; best: number }) => v.n >= 2 || v.best >= strong;
  const ranked = (m: typeof labels) => [...m].filter(([, v]) => ok(v)).sort((a, b) => b[1].w - a[1].w || (a[0] < b[0] ? -1 : 1));
  return {
    labels: ranked(labels).slice(0, limit).map(([value, v]) => ({ value, weight: Math.round(v.w * 100) / 100 })),
    folderId: ranked(folders)[0]?.[0] ?? null,
  };
}
