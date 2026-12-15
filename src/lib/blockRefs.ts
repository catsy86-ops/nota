/**
 * Bloki `^id` (Faza 3.4): znacznik na końcu linii, np. `Tekst akapitu ^pomysl`. Blok to grupa
 * linii między pustymi liniami, a przy listach i nagłówkach — jedna pozycja (punkt, nagłówek),
 * żeby `![[notatka#^id]]` nie wciągało całej listy. Znacznik nie jest widoczny w czytniku,
 * ale zostaje w treści (Yjs), więc działa na każdym urządzeniu.
 */

/** Id bloku: litery (też polskie), cyfry i myślniki, do 32 znaków. */
const ID_PATTERN = "[\\p{L}\\p{N}-]{1,32}";
/** Znacznik na końcu linii: spacja (albo początek linii) przed `^id`. */
const TAIL_RX = new RegExp(`(?:^|\\s)\\^(${ID_PATTERN})[ \\t]*$`, "u");
/** Linia zaczynająca nowy blok: pusta, punkt listy albo nagłówek. */
const BREAK_RX = /^\s*$|^\s*(?:[-*+]|\d+[.)])\s|^\s*#{1,6}\s/;
/** Nagłówek jest blokiem jednolinijkowym: tekst pod nim zaczyna już nowy blok. */
const HEADING_RX = /^\s*#{1,6}\s/;

/** Id z końca linii (`Tekst ^id` → `id`), albo `null`. */
export function blockIdOfLine(line: string): string | null {
  const m = TAIL_RX.exec(line);
  return m ? m[1] : null;
}

/** Linia bez znacznika `^id` na końcu (sam tekst bloku). */
export function stripBlockId(line: string): string {
  return line.replace(new RegExp(`(?:^|\\s)\\^${ID_PATTERN}[ \\t]*$`, "u"), "").replace(/\s+$/, "");
}

/** Id z nagłówka osadzenia / linku: `^id` → `id`; `null` dla zwykłego nagłówka. */
export function blockIdOfHeading(heading: string | null): string | null {
  if (heading === null || !heading.startsWith("^")) return null;
  const id = heading.slice(1).trim();
  return id ? id : null;
}

interface Block {
  lines: string[];
  id: string | null;
}

/** Podział treści na bloki; znacznik `^id` może stać w dowolnej linii bloku. */
function splitBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length === 0) return;
    const id = current.map(blockIdOfLine).find((x): x is string => x !== null) ?? null;
    blocks.push({ lines: current, id });
    current = [];
  };
  for (const line of content.split("\n")) {
    if (BREAK_RX.test(line)) {
      flush();
      if (line.trim() === "") continue;
    }
    current.push(line);
    if (HEADING_RX.test(line)) flush();
  }
  flush();
  return blocks;
}

/** Tekst bloku o podanym id (bez znacznika), bez względu na wielkość liter; brak → `null`. */
export function findBlock(content: string, id: string): string | null {
  const wanted = id.trim().toLowerCase();
  if (!wanted) return null;
  const block = splitBlocks(content).find((b) => b.id?.toLowerCase() === wanted);
  return block ? block.lines.map(stripBlockId).join("\n") : null;
}

/** Wszystkie id bloków notatki w kolejności występowania, bez duplikatów. */
export function listBlockIds(content: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of splitBlocks(content)) {
    if (!b.id || seen.has(b.id.toLowerCase())) continue;
    seen.add(b.id.toLowerCase());
    out.push(b.id);
  }
  return out;
}

/**
 * Podpowiedzi dla `[[Tytuł#^pre`: zapytanie rozbite na tytuł i początek id.
 * `null`, gdy zapytanie nie dotyczy bloku.
 */
export function blockRefQuery(query: string): { title: string; prefix: string } | null {
  const i = query.indexOf("#^");
  if (i < 0) return null;
  return { title: query.slice(0, i).trim(), prefix: query.slice(i + 2).toLowerCase() };
}

/** Id z tekstu bloku: pierwsze słowa małymi literami, łączone myślnikiem (do 24 znaków); pusto → „blok”. */
export function blockIdFromText(text: string): string {
  const words = stripBlockId(text)
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  let id = "";
  for (const w of words.slice(0, 3)) {
    const next = id ? `${id}-${w}` : w;
    if (next.length > 24) break;
    id = next;
  }
  return id || (words[0]?.slice(0, 24) ?? "") || "blok";
}

/**
 * „Link do tego akapitu” (N5 planu rozwoju): id bloku, w którym stoi karetka. Blok bez id dostaje `^id` na końcu
 * ostatniej linii (z pierwszych słów, unikalne w notatce: `-2`, `-3`…). `null`, gdy karetka stoi na pustej linii.
 */
export function ensureBlockIdAt(content: string, caret: number): { content: string; id: string; added: boolean } | null {
  const lines = content.split("\n");
  // Zakresy bloków w numerach linii — ten sam podział co `splitBlocks`.
  const ranges: { from: number; to: number }[] = [];
  let start = -1;
  const close = (end: number) => { if (start >= 0) ranges.push({ from: start, to: end }); start = -1; };
  lines.forEach((line, i) => {
    if (BREAK_RX.test(line)) {
      close(i - 1);
      if (line.trim() === "") return;
    }
    if (start < 0) start = i;
    if (HEADING_RX.test(line)) close(i);
  });
  close(lines.length - 1);

  let caretLine = 0;
  for (let pos = 0, i = 0; i < lines.length; i++) {
    if (caret <= pos + lines[i].length) { caretLine = i; break; }
    pos += lines[i].length + 1;
    caretLine = i + 1;
  }
  const block = ranges.find((r) => caretLine >= r.from && caretLine <= r.to);
  if (!block) return null;
  const blockLines = lines.slice(block.from, block.to + 1);
  const existing = blockLines.map(blockIdOfLine).find((x): x is string => x !== null);
  if (existing) return { content, id: existing, added: false };

  const taken = new Set(listBlockIds(content).map((x) => x.toLowerCase()));
  const base = blockIdFromText(blockLines.join(" "));
  let id = base;
  for (let n = 2; taken.has(id.toLowerCase()); n++) id = `${base.slice(0, 29)}-${n}`;
  lines[block.to] = `${lines[block.to].replace(/\s+$/, "")} ^${id}`;
  return { content: lines.join("\n"), id, added: true };
}
