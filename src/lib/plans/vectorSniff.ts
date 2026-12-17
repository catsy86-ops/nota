/**
 * Rozpoznanie pliku rysunku po bajtach, nie po `file.type` ani rozszerzeniu (plan końcowy, bezpieczeństwo plików
 * z zewnątrz). PDF czytamy (P3), DXF w P6, DWG nigdy (decyzja właściciela 2026-12-16: licencja libredwg) — dla niego
 * instrukcja konwersji. Wołający sprawdza najpierw obraz (`sniffImage`): PNG z metadanymi XMP może mieć „%PDF-” w treści.
 */
export type VectorKind = "pdf" | "dwg" | "dxf" | "dxf-binary";

/** Ile bajtów nagłówka wystarcza: `%PDF-` może stać do 1024 bajtów od początku (śmieci przed nagłówkiem). */
export const VECTOR_HEAD_BYTES = 2048;

const ascii = (bytes: Uint8Array, from: number, len: number) => String.fromCharCode(...bytes.subarray(from, from + len));

/** Para kodu grupy DXF: kod (liczba), wartość — z dowolnymi odstępami i końcami linii. */
const DXF_COMMENT = String.raw`\s*999\s*\r?\n[^\r\n]*\r?\n`;
const DXF_START = new RegExp(String.raw`^(?:\uFEFF|\u00EF\u00BB\u00BF)?(?:${DXF_COMMENT})*\s*0\s*\r?\n\s*SECTION\s*\r?\n`);

export function sniffVector(head: Uint8Array): VectorKind | null {
  if (head.length < 4) return null;
  // DWG: „AC10” i dwie cyfry wersji (AC1015 = 2000 … AC1032 = 2018+).
  if (/^AC10\d\d/.test(ascii(head, 0, 6))) return "dwg";
  const text = ascii(head, 0, Math.min(head.length, 1024 + 5));
  if (text.startsWith("AutoCAD Binary DXF")) return "dxf-binary";
  if (/%PDF-\d/.test(text)) return "pdf";
  // DXF tekstowy: pierwsza para to „0” i „SECTION”; przed nią mogą stać komentarze (kod 999, np. z ODA File Converter).
  if (DXF_START.test(ascii(head, 0, head.length))) return "dxf";
  return null;
}
