/** Same nagłówki obrazów z podanymi wymiarami (bez pikseli) — do testów limitu przed dekodowaniem. */
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 0xffff)];
const chars = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

export const pngHeader = (w: number, h: number) =>
  new Uint8Array([0x89, ...chars("PNG\r\n\x1a\n"), ...u32(13), ...chars("IHDR"), ...u32(w), ...u32(h), 8, 6, 0, 0, 0]);

/** `metadata` = bajty metadanych (segmenty APP1) przed wymiarami. */
export function jpegHeader(w: number, h: number, metadata = 0): Uint8Array<ArrayBuffer> {
  const out = [0xff, 0xd8];
  for (let left = metadata; left > 0; left -= 60_000) {
    const n = Math.min(left, 60_000);
    out.push(0xff, 0xe1, ...u16(n + 2));
    for (let i = 0; i < n; i++) out.push(0);
  }
  out.push(0xff, 0xc0, ...u16(17), 8, ...u16(h), ...u16(w), 3, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  return new Uint8Array(out);
}

export const gifHeader = (w: number, h: number) =>
  new Uint8Array([...chars("GIF89a"), w & 255, w >> 8, h & 255, h >> 8, 0, 0, 0]);
