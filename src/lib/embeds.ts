import { resolveWikiTarget, splitWikiTarget } from "@/lib/wikiLinks";
import { blockIdOfHeading, findBlock } from "@/lib/blockRefs";
import type { Note } from "@/lib/types/note";

/**
 * Osadzanie notatek (`![[notatka]]`, `![[notatka#nagłówek]]`). Czysta logika; renderuje
 * `WikiEmbed`. Notatka osadzona w osadzeniu tworzy zagnieżdżenie, więc głębokość i cykle są
 * ograniczone tutaj, a nie w komponencie.
 */

/** Stan zagnieżdżenia przekazywany rekurencyjnie: poziom i notatki otwarte wyżej (ochrona przed cyklem). */
export interface EmbedContext {
  depth: number;
  chain: string[];
}

/** Najgłębsze zagnieżdżenie: notatka w notatce w notatce. Dalej kafel robi się nieczytelny. */
export const MAX_EMBED_DEPTH = 3;

/** Osadzenie bloku `^id` (`![[notatka#^id]]`): nagłówek zaczynający się od `^`. Blok liczy `blockRefs.ts`. */
export function isBlockEmbed(heading: string | null): boolean {
  return heading !== null && heading.startsWith("^");
}

/** Treść sekcji o podanym nagłówku: od tego nagłówka do następnego o tym samym lub wyższym poziomie. */
export function extractSection(content: string, heading: string): string | null {
  const wanted = heading.trim().toLowerCase();
  const lines = content.split("\n");
  const start = lines.findIndex((line) => {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    return !!m && m[2].trim().toLowerCase() === wanted;
  });
  if (start < 0) return null;
  const level = /^(#{1,6})/.exec(lines[start])![1].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = /^(#{1,6})\s/.exec(lines[i]);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n").trimEnd();
}

/** Część osadzenia: `![[Tytuł#Nagłówek]]` → cel i nagłówek (bez wykrzyknika). */
export function splitEmbedTarget(raw: string): { title: string; heading: string | null } {
  const { title, heading } = splitWikiTarget(raw);
  return { title, heading };
}

/** Najwięcej linii osadzenia w podglądzie edytora — reszta po „…” (całość jest w czytniku). */
export const EDITOR_EMBED_LINES = 8;

/**
 * Podgląd `![[cel]]` w edytorze (podgląd na żywo CodeMirror, bez Reacta): podpis i pierwsze linie tekstu albo
 * komunikat, jak w `WikiEmbed`. Bez zagnieżdżania — osadzenia w osadzeniu zostają tekstem `![[…]]`.
 */
export function embedPreview(raw: string, notes: readonly Note[]): { caption: string; lines: string[]; more: boolean } | { notice: string } {
  const { title, heading } = splitEmbedTarget(raw);
  const note = resolveWikiTarget(title, notes.filter((n) => !n.trashed));
  if (!note) return { notice: `Nie ma notatki „${title}”.` };
  if (note.locked) return { notice: "Notatka prywatna — nie osadzam jej tutaj." };
  const blockId = blockIdOfHeading(heading);
  const body = blockId !== null ? findBlock(note.content, blockId) : heading ? extractSection(note.content, heading) : note.content;
  if (body === null) {
    return { notice: blockId !== null ? `Nie ma bloku ^${blockId} w „${note.title}”.` : `Nie ma nagłówka „${heading}” w „${note.title}”.` };
  }
  const all = body.split("\n").filter((l) => l.trim());
  return {
    caption: heading ? `${note.title} › ${heading}` : note.title,
    lines: all.slice(0, EDITOR_EMBED_LINES),
    more: all.length > EDITOR_EMBED_LINES,
  };
}
