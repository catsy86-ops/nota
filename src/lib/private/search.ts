import { fold } from "@/lib/fold";
import { matchSnippets } from "@/lib/searchHighlight";
import type { PrivateContent } from "@/lib/private/content";

/**
 * Szukanie w odszyfrowanych notatkach prywatnych. Czysta funkcja bez pamięci: nie buduje indeksu, niczego nie zapisuje
 * i nie loguje, a wynik żyje tylko tyle, co wywołujący go komponent (`PrivateSearch`). Nie używać tu `searchNotes`:
 * tamten silnik ma indeks w Workerze i zrzut w IndexedDB.
 */

export interface PrivateHit {
  id: string;
  title: string;
  /** Fragment z trafieniem poza tytułem; brak = trafienie tylko w tytule. */
  snippet?: string;
}

interface PrivateItem {
  id: string;
  content: Pick<PrivateContent, "title" | "content" | "checklist" | "labels">;
}

/** Słowa zapytania po złożeniu (bez ogonków i wielkości liter); tekst, nie wyrażenie regularne. */
export const privateSearchWords = (query: string): string[] => fold(query).split(/\s+/).filter(Boolean);

/** Każde słowo musi paść w tytule, treści, liście zadań albo etykiecie. Trafienia w tytule idą pierwsze. */
export function searchPrivate(items: readonly PrivateItem[], query: string): PrivateHit[] {
  const words = privateSearchWords(query);
  if (words.length === 0) return [];
  const inTitle: PrivateHit[] = [];
  const inBody: PrivateHit[] = [];
  for (const { id, content } of items) {
    const body = [content.content, ...content.checklist.map((i) => i.text), ...content.labels].join("\n");
    const title = fold(content.title);
    const all = `${title}\n${fold(body)}`;
    if (!words.every((w) => all.includes(w))) continue;
    const s = matchSnippets(body, words, 1)[0];
    const hit: PrivateHit = { id, title: content.title.trim(), ...(s ? { snippet: `${s.before}${s.match}${s.after}`.replace(/\s+/g, " ").trim() } : {}) };
    (words.some((w) => title.includes(w)) ? inTitle : inBody).push(hit);
  }
  return [...inTitle, ...inBody];
}
