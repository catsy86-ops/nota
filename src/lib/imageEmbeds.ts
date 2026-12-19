import { embedLineTargets } from "@/lib/embedLines";
import { ATTACH_DIR } from "@/lib/wikiLinks";

export { ATTACH_DIR };

/**
 * B2.2 planu końcowego: obraz notatki w treści, w miejscu kursora — `![[_zalaczniki/<sha256>.<ext>]]` w osobnej linii.
 * Ta sama postać, którą folder na dysku (F-1) zapisuje dla Obsidiana, więc treść nie wymaga tłumaczenia w żadną stronę.
 * Bajty zostają w magazynie obrazów pod kluczem SHA-256, a klucz — w `note.images` (kopia, synchronizacja i sprzątanie
 * magazynu liczą obrazy tylko stamtąd; zapis szkicu dopisuje brakujące — `missingImageRefs`). Galeria notatki pokazuje
 * obrazy, których widok nie rysuje w treści.
 */

/** Typ obrazu → rozszerzenie pliku. Inne typy (SVG, HEIC…) nie trafiają ani na dysk, ani do treści — zostają w galerii. */
export const IMAGE_EXT_BY_TYPE: Readonly<Record<string, string>> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/** Cel osadzenia obrazu z magazynu; `.jpeg` też (tak nazywa pliki Obsidian). */
const IMAGE_TARGET_RE = new RegExp(`^${ATTACH_DIR}/([0-9a-f]{64})\\.(?:${[...Object.values(IMAGE_EXT_BY_TYPE), "jpeg"].join("|")})$`, "i");

/** Miejsce wstawienia zapamiętane przed asynchroniczną pracą (przygotowanie obrazu): tekst pola i pozycja w nim. */
export type InsertPoint = { text: string; at: number };

/** Osadzenie pliku z `_zalaczniki/` (nazwa z rozszerzeniem). */
export const attachEmbed = (fileName: string) => `![[${ATTACH_DIR}/${fileName}]]`;

/** Linia osadzenia obrazu z magazynu. */
export function imageEmbedLine(hash: string, ext: string): string {
  return attachEmbed(`${hash}.${ext}`);
}

/** Klucz obrazu z celu osadzenia (`_zalaczniki/<sha>.<ext>`, część po `|` pomijana) albo `null`. */
export function imageEmbedRef(target: string): string | null {
  const m = IMAGE_TARGET_RE.exec(target.split("|")[0].trim());
  return m ? m[1].toLowerCase() : null;
}

/** Klucz obrazu dla każdej linii: linia, która jest tylko jego osadzeniem (poza blokiem kodu), albo `null`. */
function lineImageRefs(lines: readonly string[]): (string | null)[] {
  return embedLineTargets(lines).map((target) => (target === null ? null : imageEmbedRef(target)));
}

/** Klucze obrazów osadzonych w treści (tylko osadzenia w osobnej linii poza kodem — te rysuje czytnik i edytor). */
export function inlineImageRefs(content: string): Set<string> {
  if (!content.includes(`${ATTACH_DIR}/`)) return new Set();
  return new Set(lineImageRefs(content.split("\n")).filter((ref): ref is string => ref !== null));
}

/** Obrazy notatki do galerii: bez tych osadzonych w treści. `index` — pozycja w `images` (usuwanie, adnotacja). */
export function galleryImages(images: readonly string[] | undefined, content: string): { ref: string; index: number }[] {
  if (!images?.length) return [];
  const inline = inlineImageRefs(content);
  return images.flatMap((ref, index) => (inline.has(ref) ? [] : [{ ref, index }]));
}

/** Obrazy osadzone w treści, których nie ma w `images` (linia wróciła przez Cofnij, wklejona z innej notatki). */
export function missingImageRefs(images: readonly string[] | undefined, content: string): string[] {
  return [...inlineImageRefs(content)].filter((ref) => !images?.includes(ref));
}

/** Treść bez linii osadzeń obrazów — do eksportów, które obrazy notatki dokładają osobno (PDF, HTML, Markdown). */
export function stripImageEmbeds(content: string): string {
  if (!content.includes(`${ATTACH_DIR}/`)) return content;
  const lines = content.split("\n");
  const refs = lineImageRefs(lines);
  return lines.filter((_, i) => !refs[i]).join("\n");
}

/**
 * Treść bez linii osadzających obraz `ref` (obraz usunięty z notatki nie może zostać w treści). `at` i `line` — miejsce
 * i postać pierwszego osadzenia, żeby „Cofnij” wstawiło je z powrotem. `null` — obrazu nie ma w treści.
 */
export function removeImageEmbed(content: string, ref: string): (InsertPoint & { line: string }) | null {
  if (!content.includes(`${ATTACH_DIR}/`)) return null;
  const lines = content.split("\n");
  const refs = lineImageRefs(lines);
  const kept: string[] = [];
  let at = -1;
  let line = "";
  let pos = 0;
  for (const [i, l] of lines.entries()) {
    if (refs[i] === ref) {
      if (at < 0) { at = pos; line = l.trim(); }
      continue;
    }
    kept.push(l);
    pos += l.length + 1;
  }
  if (at < 0) return null;
  const text = kept.join("\n");
  return { text, at: Math.min(at, text.length), line };
}

/**
 * Blok linii (np. osadzeń) w miejscu `at`, zawsze w osobnych liniach: w środku linii tekst się łamie. Kursor staje na
 * początku linii za blokiem — poza linią osadzenia, więc edytor od razu pokazuje obraz.
 */
export function insertBlockAt(text: string, at: number, block: string): { text: string; caret: number } {
  const pos = Math.max(0, Math.min(at, text.length));
  const before = text.slice(0, pos);
  const after = text.slice(pos);
  const prefix = before === "" || before.endsWith("\n") ? "" : "\n";
  const suffix = after.startsWith("\n") ? "" : "\n";
  return { text: before + prefix + block + suffix + after, caret: pos + prefix.length + block.length + 1 };
}
