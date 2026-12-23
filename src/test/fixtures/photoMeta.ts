/** Małe pliki zdjęć z GPS w EXIF — poprawna budowa plików, bez prawdziwej treści obrazu. */

const chars = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const le16 = (v: number) => [v & 255, (v >>> 8) & 255];
const le32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];

/** Tekst w pakiecie XMP — po nim test poznaje, że metadane wyszły z aplikacji. */
export const XMP_MARK = "exif:GPSLatitude=50,3.6N";

/** TIFF (Intel): orientacja i GPS 50,06 N 19,93333 E. */
export function gpsTiff(orientation = 1): number[] {
  const entry = (tag: number, type: number, count: number, value: number[]) => [...le16(tag), ...le16(type), ...le32(count), ...value];
  const gpsAt = 8 + 2 + 2 * 12 + 4;
  const dataAt = gpsAt + 2 + 4 * 12 + 4;
  const deg = (d: number, m: number, s100: number) => [d, 1, m, 1, s100, 100].flatMap(le32);
  return [
    ...chars("II"), ...le16(42), ...le32(8),
    ...le16(2), ...entry(0x0112, 3, 1, [orientation, 0, 0, 0]), ...entry(0x8825, 4, 1, le32(gpsAt)), ...le32(0),
    ...le16(4), ...entry(1, 2, 2, [78, 0, 0, 0]), ...entry(2, 5, 3, le32(dataAt)), ...entry(3, 2, 2, [69, 0, 0, 0]), ...entry(4, 5, 3, le32(dataAt + 24)), ...le32(0),
    ...deg(50, 3, 3600), ...deg(19, 56, 0),
  ];
}

const segment = (marker: number, body: number[]) => [0xff, marker, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body];

export const JFIF = segment(0xe0, [...chars("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
export const ICC = segment(0xe2, [...chars("ICC_PROFILE\0"), 1, 1, 9, 9, 9]);
export const ADOBE = segment(0xee, [...chars("Adobe"), 0, 100, 0, 0, 0, 0, 1]);
const TABLES = segment(0xdb, [0, ...Array<number>(64).fill(1)]);
const FRAME = segment(0xc0, [8, 0, 60, 0, 80, 1, 1, 0x11, 0]);
/** Skan z bajtem FF w danych (FF 00) i znacznikiem RST — nie kończą obrazu. */
const SCAN = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];

/** JPEG z aparatu: EXIF z GPS, XMP, IPTC, komentarz i drugi obraz z własnym GPS po końcu pierwszego. */
export function jpegWithGps(orientation = 1): Uint8Array<ArrayBuffer> {
  const exif = segment(0xe1, [...chars("Exif\0\0"), ...gpsTiff(orientation)]);
  return new Uint8Array([
    0xff, 0xd8, ...JFIF, ...exif, ...segment(0xe1, chars(`http://ns.adobe.com/xap/1.0/\0${XMP_MARK}`)), ...ICC,
    ...segment(0xe2, chars("MPF\0II")), ...segment(0xed, chars(`Photoshop 3.0\0${XMP_MARK}`)), ...ADOBE, ...segment(0xfe, chars(XMP_MARK)),
    ...TABLES, ...FRAME, ...SCAN, 0xff, 0xd9,
    0xff, 0xd8, ...exif, 0xff, 0xd9,
  ]);
}

/** Ten sam obraz bez metadanych (orientacja 1), czyli oczekiwany wynik czyszczenia. */
export const cleanJpeg = () => new Uint8Array([0xff, 0xd8, ...JFIF, ...ICC, ...ADOBE, ...TABLES, ...FRAME, ...SCAN, 0xff, 0xd9]);

function crc(bytes: number[]): number {
  let c = 0xffffffff;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
export const pngChunk = (type: string, body: number[]) => [...be32(body.length), ...chars(type), ...body, ...be32(crc([...chars(type), ...body]))];
export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const PNG_IHDR = pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
export const PNG_IDAT = pngChunk("IDAT", [0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
export const PNG_IEND = pngChunk("IEND", []);

export const pngWithGps = (orientation = 1) => new Uint8Array([
  ...PNG_SIGNATURE, ...PNG_IHDR, ...pngChunk("eXIf", gpsTiff(orientation)), ...pngChunk("iTXt", chars(`XML:com.adobe.xmp\0\0\0\0\0${XMP_MARK}`)), ...PNG_IDAT, ...PNG_IEND,
]);

export const webpChunk = (type: string, body: number[]) => [...chars(type), ...le32(body.length), ...body, ...(body.length % 2 ? [0] : [])];
export const webpFile = (chunks: number[]) => new Uint8Array([...chars("RIFF"), ...le32(chunks.length + 4), ...chars("WEBP"), ...chunks]);
/** `flags` VP8X: 0x08 = EXIF, 0x04 = XMP. */
export const webpHeader = (flags: number) => webpChunk("VP8X", [flags, 0, 0, 0, 79, 0, 0, 59, 0, 0]);
export const WEBP_IMAGE = webpChunk("VP8 ", [1, 2, 3]);

export const webpWithGps = (orientation = 1) => webpFile([
  ...webpHeader(0x0c), ...WEBP_IMAGE, ...webpChunk("EXIF", gpsTiff(orientation)), ...webpChunk("XMP ", chars(XMP_MARK)),
]);

/** Bajty jako tekst jednobajtowy — do szukania śladów metadanych w pliku. */
export const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("");
