import type { Note } from "@/lib/types/note";

/**
 * Faza 9: notatka → fragmenty do osadzenia. Każdy fragment to akapity sklejone do ~`CHUNK_CHARS` znaków
 * z tytułem na początku (krótki akapit bez tytułu niewiele mówi). Prefiks „passage: ” wymaga model e5.
 * Notatki prywatne (`locked`, szyfrogram w `vault`) i kosz nie dają fragmentów — nie trafiają do indeksu.
 */
export const CHUNK_CHARS = 900;
export const MAX_CHUNKS = 6;

export interface NotePassages {
  id: string;
  /** Odcisk tekstu fragmentów: ten sam = osadzenia aktualne, nie liczymy ponownie. */
  fp: string;
  passages: string[];
}

/** Notatka, którą wolno osadzać: jawna i nie w koszu. */
export function embeddable(n: Pick<Note, "locked" | "vault" | "trashed">): boolean {
  return !n.locked && !n.vault && !n.trashed;
}

/** Więcej tekstu i tak nie trafi do fragmentów (`CHUNK_CHARS` × `MAX_CHUNKS`) — dłuższa treść jest ucinana przed regexami. */
export const MAX_SOURCE_CHARS = 16_000;

/**
 * Markdown na prosty tekst: obrazy, adresy linków, znaczniki formatowania i HTML odpadają, `[[cel|tekst]]` zostaje tekstem.
 * Klasy znaków mają limit długości i nie przechodzą przez nową linię: niedomknięte `[`, `[[` czy `<` w treści z importu
 * nie skanują reszty tekstu (bez limitu 64 KB samych `[` to ~5 s w głównym wątku).
 */
export function plainText(md: string): string {
  return md.slice(0, MAX_SOURCE_CHARS)
    .replace(/```[\s\S]{0,4000}?```/g, (m) => m.replace(/```\w*/g, ""))
    .replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,2000}\)/g, "")
    .replace(/!\[\[[^\]\n]{0,300}\]\]/g, "")
    .replace(/\[\[([^\]|\n]{1,300})\|([^\]\n]{1,300})\]\]/g, "$2")
    .replace(/\[\[([^\]\n]{1,300})\]\]/g, "$1")
    .replace(/\[([^\]\n]{1,300})\]\([^)\n]{0,2000}\)/g, "$1")
    .replace(/<[^>\n]{1,200}>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]\s\[[ xX]\]|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_~`=]{1,3}/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Dzieli tekst na fragmenty po akapitach; za długi akapit tnie po zdaniach, a w ostateczności twardo. */
export function chunkText(text: string, size = CHUNK_CHARS, max = MAX_CHUNKS): string[] {
  const parts: string[] = [];
  for (const para of text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (para.length <= size) { parts.push(para); continue; }
    let buf = "";
    for (const sent of para.split(/(?<=[.!?…])\s+/)) {
      if (buf && buf.length + sent.length + 1 > size) { parts.push(buf); buf = ""; }
      if (sent.length > size) { for (let i = 0; i < sent.length; i += size) parts.push(sent.slice(i, i + size)); continue; }
      buf = buf ? `${buf} ${sent}` : sent;
    }
    if (buf) parts.push(buf);
  }
  const chunks: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur && cur.length + p.length + 2 > size) { chunks.push(cur); cur = ""; if (chunks.length >= max) break; }
    cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur && chunks.length < max) chunks.push(cur);
  return chunks;
}

/** FNV-1a 32 bit szesnastkowo — odcisk do porównania, nie zabezpieczenie. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function notePassages(n: Note, modelTag: string): NotePassages | null {
  if (!embeddable(n)) return null;
  const title = n.title.trim();
  const body = [
    plainText(n.content ?? ""),
    (n.checklist ?? []).map((c) => c.text.trim()).filter(Boolean).join("\n"),
    n.labels.length ? n.labels.map((l) => `#${l}`).join(" ") : "",
  ].filter(Boolean).join("\n\n");
  const chunks = chunkText(body);
  if (!chunks.length && !title) return null;
  const passages = (chunks.length ? chunks : [""]).map((c) => `passage: ${title}${title && c ? "\n" : ""}${c}`);
  return { id: n.id, fp: `${modelTag}:${fnv1a(passages.join("\u0000"))}`, passages };
}

/** Zapytanie użytkownika w postaci, której oczekuje e5. */
export function queryText(q: string): string {
  return `query: ${q.trim()}`;
}
