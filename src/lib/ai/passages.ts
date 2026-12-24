import { fnv1a } from "@/lib/fnv1a";
import { plainText } from "@/lib/plainText";
import type { Note } from "@/lib/types/note";

/**
 * Faza 9: notatka → fragmenty do osadzenia. Każdy fragment to akapity sklejone do ~`CHUNK_CHARS` znaków
 * z tytułem na początku (krótki akapit bez tytułu niewiele mówi). Prefiks e5 („passage: ”) dokłada Worker (`embed`).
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
  const passages = (chunks.length ? chunks : [""]).map((c) => `${title}${title && c ? "\n" : ""}${c}`);
  return { id: n.id, fp: `${modelTag}:${fnv1a(passages.join("\u0000"))}`, passages };
}
