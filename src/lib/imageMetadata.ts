import { exifOrientation } from "@/lib/exif";
import { crc32 } from "@/lib/exportZip";

/**
 * Usuwa metadane ze zdjęcia, które wychodzi z aplikacji (D8 audytu Pracy 2026-12-23): GPS i resztę EXIF, XMP, IPTC,
 * komentarze oraz dane doklejone za obrazem (drugi obraz z telefonu ma własny EXIF). Bez ponownej kompresji: piksele
 * są bajt w bajt te same. Zostaje profil kolorów, a z EXIF sama orientacja, żeby zdjęcie się nie obróciło.
 *
 * Działa na wyjściu, nie przy zapisie: klucz w `imageStore` to SHA-256 bajtów, więc zapisane zdjęcie zostaje, jakie było.
 * JPEG, PNG i WebP rozpoznaje po bajtach; inne pliki (PDF, GIF, HEIC) wracają bez zmian. Uszkodzony plik nie rzuca
 * wyjątku: wychodzi to, co dało się odczytać.
 */

type Bytes = Uint8Array<ArrayBuffer>;

export function stripImageMetadata(b: Bytes): Bytes {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return stripJpeg(b);
  if (b[0] === 0x89 && tag(b, 1, 3) === "PNG") return stripPng(b);
  if (tag(b, 0, 4) === "RIFF" && tag(b, 8, 4) === "WEBP") return stripWebp(b);
  return b;
}

const tag = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

function concat(parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Najmniejszy EXIF (TIFF z jednym polem): sama orientacja. */
const orientationTiff = (o: number) => new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

const EXIF_HEADER = "Exif\0\0";
/** TIFF z nagłówkiem „Exif” albo bez niego (WebP bywa zapisany w obu postaciach). */
const tiffOf = (b: Uint8Array) => (tag(b, 0, 6) === EXIF_HEADER ? b.subarray(6) : b);

/** Segmenty APPn potrzebne do poprawnego wyświetlenia: JFIF, profil kolorów i przestrzeń barw Adobe. */
const JPEG_APP_KEEP: Readonly<Record<number, string>> = { 0xe0: "JFIF\0", 0xe2: "ICC_PROFILE\0", 0xee: "Adobe" };

function stripJpeg(b: Bytes): Bytes {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Uint8Array[] = [b.subarray(0, 2)];
  let exifSeen = false;
  let p = 2;
  while (p + 1 < b.length) {
    const marker = b[p + 1];
    // Śmieci i wypełnienie między segmentami: dekodery też szukają najbliższego znacznika.
    if (b[p] !== 0xff || marker === 0xff) { p++; continue; }
    // Koniec obrazu: wszystko dalej (MPF, film z „ruchomego zdjęcia”) to osobne dane.
    if (marker === 0xd9) { out.push(b.subarray(p, p + 2)); break; }
    // Znaczniki bez długości (TEM, RST, SOI).
    if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { p += 2; continue; }
    if (p + 4 > b.length) break;
    const end = p + 2 + v.getUint16(p + 2);
    if (end < p + 4 || end > b.length) break;
    const body = b.subarray(p + 4, end);
    if (marker === 0xe1) {
      if (!exifSeen && tag(body, 0, 6) === EXIF_HEADER) {
        exifSeen = true;
        const o = exifOrientation(tiffOf(body));
        // FF E1, długość 34 = 2 + „Exif\0\0” + 26 bajtów TIFF.
        if (o > 1) out.push(new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0]), orientationTiff(o));
      }
    } else if (marker < 0xe0 || (JPEG_APP_KEEP[marker] !== undefined && tag(body, 0, JPEG_APP_KEEP[marker].length) === JPEG_APP_KEEP[marker])) {
      const next = marker === 0xda ? scanEnd(b, end) : end;
      out.push(b.subarray(p, next));
      p = next;
      continue;
    }
    p = end;
  }
  return concat(out);
}

/** Koniec danych skanu od `from`: pierwszy znacznik, który nie jest bajtem FF z danych (FF 00) ani RST. */
function scanEnd(b: Uint8Array, from: number): number {
  let p = b.indexOf(0xff, from);
  while (p >= 0 && p + 1 < b.length) {
    const n = b[p + 1];
    if (n !== 0 && n !== 0xff && !(n >= 0xd0 && n <= 0xd7)) return p;
    p = b.indexOf(0xff, n === 0xff ? p + 1 : p + 2);
  }
  return b.length;
}

/** Fragmenty PNG, które wpływają na obraz; reszta to opisy (`tEXt`, `iTXt` z XMP, `eXIf`, data). */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "bKGD", "pHYs", "acTL", "fcTL", "fdAT"]);

function stripPng(b: Bytes): Bytes {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let p = 8;
  while (p + 8 <= b.length) {
    const type = tag(b, p + 4, 4);
    const end = p + 12 + v.getUint32(p);
    // Ucięty plik: sam obraz zostaje do końca (przeglądarka pokaże jego górę), opisów nie przepuszczamy.
    if (PNG_KEEP.has(type)) out.push(b.subarray(p, end));
    else if (type === "eXIf") {
      const o = exifOrientation(tiffOf(b.subarray(p + 8, end - 4)));
      if (o > 1) out.push(pngChunk("eXIf", orientationTiff(o)));
    }
    if (type === "IEND") break;
    p = end;
  }
  return concat(out);
}

function pngChunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  v.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);
/** Flagi `VP8X`: w pliku jest EXIF, w pliku jest XMP. */
const WEBP_EXIF = 0x08, WEBP_XMP = 0x04;

function stripWebp(b: Bytes): Bytes {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Uint8Array[] = [b.slice(0, 12)];
  let header: Uint8Array | null = null;
  let p = 12;
  while (p + 8 <= b.length) {
    const type = tag(b, p, 4);
    const size = v.getUint32(p + 4, true);
    const end = p + 8 + size + (size % 2);
    if (WEBP_KEEP.has(type)) {
      const chunk = b.slice(p, end);
      if (type === "VP8X" && chunk.length > 8) { header = chunk; header[8] &= ~(WEBP_EXIF | WEBP_XMP); }
      out.push(chunk);
    } else if (type === "EXIF" && header) {
      const o = exifOrientation(tiffOf(b.subarray(p + 8, p + 8 + size)));
      if (o > 1) {
        header[8] |= WEBP_EXIF;
        out.push(new Uint8Array([0x45, 0x58, 0x49, 0x46, 26, 0, 0, 0]), orientationTiff(o));
      }
    }
    p = end;
  }
  const file = concat(out);
  new DataView(file.buffer).setUint32(4, file.length - 8, true);
  return file;
}
