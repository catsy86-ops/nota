import { compareText } from "@/lib/locale";
import type { Note } from "@/lib/types/note";
import { blockIdOfHeading, findBlock, listBlockIds } from "@/lib/blockRefs";
import { wikiTargets, type WikiLinkRef } from "@/lib/wikiLinks";

export interface BlockBacklink {
  /** Id bloku bez `^`. */
  id: string;
  /** Początek tekstu bloku; `null` = bloku już nie ma, a link został. */
  text: string | null;
  refs: WikiLinkRef[];
}

const TEXT_MAX = 90;
/** Znacznik listy, nagłówka albo cytatu na początku bloku — w podglądzie zbędny. */
const LEAD = /^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/;

function excerpt(block: string): string {
  const line = block.replace(LEAD, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
  return line.length > TEXT_MAX ? `${line.slice(0, TEXT_MAX).trimEnd()}…` : line;
}

/**
 * Linki do konkretnych akapitów notatki (`[[Tytuł#^id]]` i `![[Tytuł#^id]]`, N6): blok → notatki, które na niego wskazują.
 * Kolejność jak w treści, bloki usunięte na końcu. Linki z samej notatki i z prywatnych się nie liczą.
 * `sources` — wystarczą notatki z `backlinksOf`.
 */
export function blockBacklinks(note: Pick<Note, "id" | "title" | "content" | "aliases">, sources: readonly Note[]): BlockBacklink[] {
  const names = new Set([note.title, ...(note.aliases ?? [])].map((t) => t.trim().toLowerCase()).filter(Boolean));
  const byBlock = new Map<string, { id: string; refs: Map<string, WikiLinkRef> }>();
  for (const src of sources) {
    if (src.id === note.id || src.locked) continue;
    for (const t of wikiTargets(src.content)) {
      const id = blockIdOfHeading(t.heading);
      if (!id || !names.has(t.title.toLowerCase())) continue;
      const entry = byBlock.get(id.toLowerCase()) ?? { id, refs: new Map() };
      entry.refs.set(src.id, { id: src.id, title: src.title.trim() });
      byBlock.set(id.toLowerCase(), entry);
    }
  }
  if (byBlock.size === 0) return [];
  const order = new Map(listBlockIds(note.content).map((id, i) => [id.toLowerCase(), i]));
  return [...byBlock.entries()]
    .sort(([a], [b]) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || compareText(a, b))
    .map(([, { id, refs }]) => {
      const block = findBlock(note.content, id);
      return { id, text: block === null ? null : excerpt(block) || `^${id}`, refs: [...refs.values()] };
    });
}
