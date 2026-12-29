import { fold } from "@/lib/searchQuery";

/**
 * Wyróżnianie trafień w kaflach i czytniku. Dopasowanie idzie po `fold` — tej samej normalizacji co
 * wyszukiwarka (bez ogonków, małe litery), więc „zolw” trafia w „żółw”. Każdy znak tekstu
 * zachowuje swoją pozycję w oryginale, dzięki czemu zaznaczamy fragment, jaki widzi użytkownik.
 */

interface Folded {
  chars: string;
  /** Pozycja w oryginale, z której pochodzi znak składanego tekstu. */
  from: number[];
  /** Koniec (wyłącznie) tego samego fragmentu w oryginale. */
  to: number[];
}

/**
 * `fold` dla jednego znaku: ASCII od ręki, reszta z pamięci (`normalize` na każdym znaku treści kosztował ~0,3 s
 * na zapytanie przy 3000 notatkach i dławieniu ×4 — kafle wołają to dla zapowiedzi trafienia).
 */
const foldedChars = new Map<string, string>();
function foldChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code < 128) return code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : ch;
  let f = foldedChars.get(ch);
  if (f === undefined) { f = fold(ch); foldedChars.set(ch, f); }
  return f;
}

function foldWithMap(text: string): Folded {
  let chars = "";
  const from: number[] = [];
  const to: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = foldChar(text[i]);
    // Osobny znak łączący (tekst w NFD: „o” + kreska) znika po `fold` — należy do litery przed nim, żeby zaznaczenie jej nie ucięło.
    if (!f && to.length > 0) to[to.length - 1] = i + 1;
    for (const c of f) {
      chars += c;
      from.push(i);
      to.push(i + 1);
    }
  }
  return { chars, from, to };
}

interface HighlightPart { text: string; hit: boolean }

/** Zakresy trafień `[od, do)` w oryginalnym tekście: po kolei, nakładające się połączone. Puste tokeny są pomijane. */
function matchRanges(text: string, tokens: readonly string[]): [number, number][] {
  const needles = tokens.map((t) => fold(t)).filter((t) => t.length > 0);
  if (!text || needles.length === 0) return [];

  const f = foldWithMap(text);
  const ranges: [number, number][] = [];
  for (const needle of needles) {
    let at = f.chars.indexOf(needle);
    while (at !== -1) {
      const start = f.from[at];
      const end = f.to[at + needle.length - 1];
      if (start !== undefined && end !== undefined) ranges.push([start, end]);
      at = f.chars.indexOf(needle, at + needle.length);
    }
  }

  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

/** Tekst podzielony na fragmenty z trafieniem i bez. */
export function matchParts(text: string, tokens: readonly string[]): HighlightPart[] {
  const ranges = matchRanges(text, tokens);
  if (ranges.length === 0) return [{ text, hit: false }];

  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const [s, e] of ranges) {
    if (s > cursor) parts.push({ text: text.slice(cursor, s), hit: false });
    parts.push({ text: text.slice(s, e), hit: true });
    cursor = e;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), hit: false });
  return parts;
}

interface Snippet { before: string; match: string; after: string }

/** Do `max` trafień z kontekstem — lista nad treścią w czytniku. Trafienia z początku tekstu (ten sam początek kontekstu) dają jeden fragment. */
export function matchSnippets(text: string, tokens: readonly string[], max = 3): Snippet[] {
  const out: Snippet[] = [];
  const seen = new Set<number>();
  for (const [s, e] of matchRanges(text, tokens)) {
    if (out.length >= max) break;
    const start = Math.max(0, s - 40);
    if (seen.has(start)) continue;
    seen.add(start);
    out.push({
      before: (start > 0 ? "…" : "") + text.slice(start, s),
      match: text.slice(s, e),
      after: text.slice(e, e + 60) + (e + 60 < text.length ? "…" : ""),
    });
  }
  return out;
}

/** Pierwsze trafienie w treści z kontekstem — do zapowiedzi kafla, gdy trafienie jest tylko w treści. */
export function firstSnippet(text: string, tokens: readonly string[], radius = 40): Snippet | null {
  const parts = matchParts(text, tokens);
  const at = parts.findIndex((p) => p.hit);
  if (at === -1) return null;
  const before = parts.slice(0, at).map((p) => p.text).join("");
  const match = parts[at].text;
  const after = parts.slice(at + 1).map((p) => p.text).join("");
  const cut = before.length > radius ? "…" + before.slice(before.length - radius) : before;
  const tail = after.length > radius ? after.slice(0, radius) + "…" : after;
  return { before: cut, match, after: tail };
}
