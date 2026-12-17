import { parseInertHtml } from "@/lib/trustedTypes";

/**
 * HTML ze schowka → Markdown dla wklejania w kompozytorze i w otwartej notatce (B2.1 planu końcowego). Obsługuje to,
 * co zwykle kopiuje się ze stron i dokumentów: nagłówki, pogrubienie, kursywę, listy (także zagnieżdżone), tabele
 * (tabela Markdown z `|`), linki (tylko http/https), kod i cytaty. Obraz z adresem http/https staje się linkiem
 * `[obraz: opis](adres)` — bez ładowania z cudzego serwera; obrazy z `data:` przekazuje się przez `images`.
 * Skrypty, style i nieznane znaczniki są pomijane, a ich tekst zostaje.
 */

const SKIP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "HEAD", "TEMPLATE", "NOSCRIPT"]);
const CONTAINER = new Set(["P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "TR", "TD", "TH", "TBODY", "THEAD", "CENTER", "FIGURE"]);
/** Najwięcej obrazów `data:` z jednego wklejenia. */
const DATA_IMAGES_MAX = 10;

/** Obrazy osadzone (`data:image/...`) ze wklejenia: znacznik w tekście → adres danych; zapisuje je wołający. */
let dataImages: { marker: string; src: string }[] | null = null;

function safeHref(href: string | null): string | null {
  if (!href) return null;
  try {
    const u = new URL(href.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/** Tekst i adres linku Markdown nie mogą wyjść poza `[…](…)` (przegląd bezpieczeństwa F-1). */
const linkText = (t: string) => t.replace(/[[\]]/g, (c) => `\\${c}`);
const linkHref = (h: string) => h.replace(/[()\s]/g, (c) => encodeURIComponent(c).replace("(", "%28").replace(")", "%29"));

/** Jeden węzeł jako tekst wewnątrz akapitu (pogrubienie, kursywa, linki, kod, łamanie wiersza). */
function inlineNode(node: Node): string {
  if (node.nodeType === 3) return (node as Text).data.replace(/\s+/g, " ");
  if (node.nodeType !== 1) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (SKIP.has(tag)) return "";
  if (tag === "BR") return "\n";
  if (tag === "IMG") return imageText(el);
  const inner = Array.from(el.childNodes).map(inlineNode).join("");
  const text = inner.trim();
  if (!text) return inner;
  if (tag === "STRONG" || tag === "B") return `**${text}**`;
  if (tag === "EM" || tag === "I") return `*${text}*`;
  if (tag === "CODE") return `\`${text}\``;
  if (tag === "A") {
    const href = safeHref(el.getAttribute("href"));
    return href ? `[${linkText(text)}](${linkHref(href)})` : inner;
  }
  return inner;
}

/** Bloki: akapity, nagłówki, listy, cytaty, bloki kodu. Tekst wewnątrzliniowy zbiera się w jeden akapit. */
function blocks(node: Node, out: string[]): void {
  let buf = "";
  const flush = () => {
    const t = buf.replace(/[ \t]+\n/g, "\n").trim();
    if (t) out.push(t);
    buf = "";
  };
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) { buf += inlineNode(child); continue; }
    if (child.nodeType !== 1) continue;
    const el = child as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) continue;
    if (/^H[1-6]$/.test(tag)) {
      flush();
      out.push(`${"#".repeat(Number(tag[1]))} ${Array.from(el.childNodes).map(inlineNode).join("").trim()}`);
    } else if (tag === "PRE") {
      flush();
      out.push("```\n" + (el.textContent ?? "").replace(/\n+$/, "") + "\n```");
    } else if (tag === "UL" || tag === "OL") {
      flush();
      // Pozycje jednej listy to jeden blok, z pojedynczymi podziałami linii.
      const items = listLines(el, 0);
      if (items.length) out.push(items.join("\n"));
    } else if (tag === "TABLE") {
      flush();
      const t = tableText(el);
      if (t) out.push(t);
    } else if (tag === "BLOCKQUOTE") {
      flush();
      const inner: string[] = [];
      blocks(el, inner);
      out.push(inner.join("\n\n").split("\n").map((l) => `> ${l}`).join("\n"));
    } else if (CONTAINER.has(tag)) {
      flush();
      blocks(el, out);
    } else {
      buf += inlineNode(el);
    }
    if (tag === "BR") buf += "\n";
  }
  flush();
}

/** Markdown z kawałka HTML; pusty napis, gdy nie ma tekstu do wklejenia. Obrazy `data:` są pomijane. */
export function htmlToMarkdown(html: string): string {
  return stripImageMarkers(htmlToMarkdownWithImages(html).markdown);
}

/**
 * Jak `htmlToMarkdown`, ale obrazy osadzone (`data:`) zostają w tekście jako znaczniki `marker` — wołający zapisuje je
 * w magazynie obrazów i podmienia na `![[klucz]]` (B2.2), a niezapisane usuwa (`stripImageMarkers`).
 */
export function htmlToMarkdownWithImages(html: string): { markdown: string; images: { marker: string; src: string }[] } {
  if (typeof DOMParser === "undefined") return { markdown: "", images: [] };
  const doc = parseInertHtml(html);
  const out: string[] = [];
  const images: { marker: string; src: string }[] = [];
  dataImages = images;
  try {
    blocks(doc.body, out);
  } finally {
    dataImages = null;
  }
  return { markdown: out.join("\n\n").replace(/\n{3,}/g, "\n\n").trim(), images };
}

export const stripImageMarkers = (md: string) => md.replace(/\[\[obraz-wklejony-\d+\]\]/g, "");

function imageText(el: HTMLElement): string {
  const alt = (el.getAttribute("alt") ?? "").replace(/[[\]\n]/g, " ").trim().slice(0, 80);
  const src = (el.getAttribute("src") ?? "").trim();
  if (/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src) && dataImages && dataImages.length < DATA_IMAGES_MAX) {
    const marker = `[[obraz-wklejony-${dataImages.length}]]`;
    dataImages.push({ marker, src });
    return marker;
  }
  const href = safeHref(src);
  return href ? `[obraz${alt ? `: ${alt}` : ""}](${linkHref(href)})` : alt;
}

/** Lista jako wiersze Markdown; podlisty wcięte o 2 spacje na poziom. */
function listLines(list: Element, depth: number): string[] {
  const ordered = list.tagName.toUpperCase() === "OL";
  const lines: string[] = [];
  let n = 0;
  for (const li of Array.from(list.children)) {
    if (li.tagName.toUpperCase() !== "LI") continue;
    const own = Array.from(li.childNodes).filter((c) => !(c.nodeType === 1 && /^(UL|OL)$/i.test((c as Element).tagName)));
    const text = own.map(inlineNode).join("").replace(/\s*\n\s*/g, " ").trim();
    lines.push(`${"  ".repeat(depth)}${ordered ? `${++n}.` : "-"} ${text}`);
    for (const sub of Array.from(li.children)) if (/^(UL|OL)$/i.test(sub.tagName)) lines.push(...listLines(sub, depth + 1));
  }
  return lines;
}

/** Tabela Markdown: pierwszy wiersz to nagłówek; `|` w komórce jest uciekany. */
function tableText(table: Element): string {
  const rows = Array.from(table.querySelectorAll("tr")).filter((tr) => tr.closest("table") === table)
    .map((tr) => Array.from(tr.children).filter((c) => /^(TD|TH)$/i.test(c.tagName))
      .map((c) => Array.from(c.childNodes).map(inlineNode).join("").replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")))
    .filter((r) => r.length > 0);
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [line(rows[0]), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
}
