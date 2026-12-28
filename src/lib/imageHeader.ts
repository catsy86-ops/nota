/**
 * Typ i wymiary obrazu z nagłówka pliku, bez dekodowania. Mały plik o ogromnych wymiarach („bomba dekompresji”) trzeba
 * rozpoznać, zanim przeglądarka zarezerwuje pamięć na jego piksele. Korzystają: obrazy notatek i zdjęcia
 * (`imagePrepare.ts`), import notatek, Plany (`plans/imageSniff.ts`) i paczka budowy.
 */

export interface SniffedImage {
  type: "image/png" | "image/jpeg" | "image/webp";
  w: number;
  h: number;
}

const ascii = (b: Uint8Array, at: number, s: string) => s.split("").every((c, i) => b[at + i] === c.charCodeAt(0));
const u16be = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u32be = (b: Uint8Array, at: number) => ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];
const u16le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
const u24le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);

function png(b: Uint8Array): SniffedImage | null {
  // Sygnatura + pierwszy fragment musi być IHDR.
  if (b.length < 24 || !(b[0] === 0x89 && ascii(b, 1, "PNG\r\n\x1a\n") && ascii(b, 12, "IHDR"))) return null;
  return { type: "image/png", w: u32be(b, 16), h: u32be(b, 20) };
}

function jpeg(b: Uint8Array): SniffedImage | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    // SOF0–SOF15 bez DHT (C4), JPG (C8) i DAC (CC): wysokość i szerokość ramki.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { type: "image/jpeg", w: u16be(b, i + 7), h: u16be(b, i + 5) };
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    i += 2 + u16be(b, i + 2);
  }
  return null;
}

function webp(b: Uint8Array): SniffedImage | null {
  if (b.length < 30 || !ascii(b, 0, "RIFF") || !ascii(b, 8, "WEBP")) return null;
  if (ascii(b, 12, "VP8X")) return { type: "image/webp", w: u24le(b, 24) + 1, h: u24le(b, 27) + 1 };
  if (ascii(b, 12, "VP8L")) {
    if (b[20] !== 0x2f) return null;
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { type: "image/webp", w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (ascii(b, 12, "VP8 ")) {
    // Ramka kluczowa: kod startowy 9d 01 2a, potem 14-bitowe wymiary.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { type: "image/webp", w: u16le(b, 26) & 0x3fff, h: u16le(b, 28) & 0x3fff };
  }
  return null;
}

/** Typ i wymiary z pierwszych bajtów pliku (wystarczy ~64 KB — JPEG z dużym EXIF ma SOF dalej). */
export function sniffImage(head: Uint8Array): SniffedImage | null {
  return png(head) ?? jpeg(head) ?? webp(head);
}

/** Ile bajtów czytamy na początek; wymiary dalej ma tylko JPEG z dużymi metadanymi (EXIF, XMP, profil kolorów). */
const HEAD_BYTES = 64 * 1024;

/** GIF: rozmiar płótna z nagłówka. Osobno, bo `sniffImage` jest też listą formatów przyjmowanych przez Plany. */
function gifPixels(b: Uint8Array): number | null {
  if (b.length < 10 || !(ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a"))) return null;
  return u16le(b, 6) * u16le(b, 8);
}

/** Liczba pikseli z nagłówka; `null` = nieznany format (HEIC, AVIF, SVG…) albo uszkodzony nagłówek. */
export function imagePixels(bytes: Uint8Array): number | null {
  const s = sniffImage(bytes);
  return s ? s.w * s.h : gifPixels(bytes);
}

/** Jak {@link imagePixels}, z pliku: zwykle czyta tylko początek, a JPEG bez wymiarów na początku — w całości. */
export async function blobPixels(blob: Blob): Promise<number | null> {
  const head = new Uint8Array(await blob.slice(0, HEAD_BYTES).arrayBuffer());
  const pixels = imagePixels(head);
  if (pixels !== null || blob.size <= HEAD_BYTES || head[0] !== 0xff || head[1] !== 0xd8) return pixels;
  return imagePixels(new Uint8Array(await blob.arrayBuffer()));
}
