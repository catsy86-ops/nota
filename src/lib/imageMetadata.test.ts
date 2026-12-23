import { describe, expect, it } from "vitest";
import {
  ADOBE, cleanJpeg, ICC, JFIF, jpegWithGps, latin1, PNG_IDAT, PNG_IEND, PNG_IHDR, PNG_SIGNATURE, pngWithGps, WEBP_IMAGE, webpFile, webpHeader, webpWithGps, XMP_MARK,
} from "@/test/fixtures/photoMeta";
import { exifOrientation, readExif } from "./exif";
import { stripImageMetadata } from "./imageMetadata";

/** TIFF z pierwszego „Exif” w JPEG-u. */
const orientationOf = (b: Uint8Array) => {
  const at = latin1(b).indexOf("Exif\0\0");
  return at < 0 ? undefined : exifOrientation(b.subarray(at + 6));
};

describe("stripImageMetadata — JPEG", () => {
  it("plik testowy naprawdę ma GPS", () => {
    expect(readExif(jpegWithGps()).geo).toEqual({ lat: 50.06, lng: 19.93333, acc: 50 });
  });

  it("wycina EXIF, XMP, IPTC, komentarz, MPF i obraz doklejony za końcem; reszta zostaje bajt w bajt", () => {
    expect(stripImageMetadata(jpegWithGps())).toEqual(cleanJpeg());
    const out = latin1(cleanJpeg());
    for (const kept of [JFIF, ICC, ADOBE]) expect(out).toContain(latin1(new Uint8Array(kept)));
  });

  it("orientacja 2–8 zostaje jako jedyne pole EXIF", () => {
    for (let o = 2; o <= 8; o++) {
      const out = stripImageMetadata(jpegWithGps(o));
      expect(orientationOf(out)).toBe(o);
      expect(readExif(out)).toEqual({});
      expect(out.length).toBe(cleanJpeg().length + 36);
      expect(latin1(out)).not.toContain(XMP_MARK);
    }
  });

  it("czysty plik i ponowne czyszczenie niczego nie zmieniają; wejście zostaje nietknięte", () => {
    expect(stripImageMetadata(cleanJpeg())).toEqual(cleanJpeg());
    const once = stripImageMetadata(jpegWithGps(6));
    expect(stripImageMetadata(once)).toEqual(once);
    const input = jpegWithGps(6);
    stripImageMetadata(input);
    expect(input).toEqual(jpegWithGps(6));
  });

  it("kilka skanów (zdjęcie progresywne) zostaje w całości", () => {
    const one = cleanJpeg();
    const scan = one.subarray(latin1(one).indexOf("\xff\xda"), one.length - 2);
    const progressive = new Uint8Array([...one.subarray(0, one.length - 2), ...scan, 0xff, 0xd9]);
    expect(stripImageMetadata(progressive)).toEqual(progressive);
  });
});

describe("stripImageMetadata — PNG i WebP", () => {
  it("PNG: bez eXIf i XMP, a obrót zostaje w poprawnym fragmencie", () => {
    expect(stripImageMetadata(pngWithGps())).toEqual(new Uint8Array([...PNG_SIGNATURE, ...PNG_IHDR, ...PNG_IDAT, ...PNG_IEND]));
    const turned = stripImageMetadata(pngWithGps(6));
    const at = latin1(turned).indexOf("eXIf");
    expect(exifOrientation(turned.subarray(at + 4))).toBe(6);
    expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, ...turned.subarray(at + 4, at + 30)]))).toEqual({});
    expect(latin1(turned)).not.toContain(XMP_MARK);
  });

  it("WebP: bez EXIF i XMP, flagi i rozmiar poprawione; przy obrocie zostaje sama orientacja", () => {
    expect(stripImageMetadata(webpWithGps())).toEqual(webpFile([...webpHeader(0), ...WEBP_IMAGE]));
    const turned = stripImageMetadata(webpWithGps(6));
    const text = latin1(turned);
    expect(exifOrientation(turned.subarray(text.indexOf("EXIF") + 8))).toBe(6);
    expect(turned[20]).toBe(0x08);
    expect(new DataView(turned.buffer).getUint32(4, true)).toBe(turned.length - 8);
    expect(text).not.toContain(XMP_MARK);
  });
});

describe("stripImageMetadata — inne i uszkodzone pliki", () => {
  it("nieznany format wraca bez zmian", () => {
    const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    for (const b of [new Uint8Array([]), new Uint8Array([1, 2, 3]), bytesOf("%PDF-1.7 x"), bytesOf("GIF89a...")]) {
      expect(stripImageMetadata(b)).toBe(b);
    }
  });

  it("ucięty w dowolnym miejscu plik nie rzuca wyjątku i nie przepuszcza GPS ani XMP", () => {
    for (const full of [jpegWithGps(6), pngWithGps(6), webpWithGps(6)]) {
      for (let cut = 0; cut < full.length; cut++) {
        const out = stripImageMetadata(full.slice(0, cut));
        if (cut < 12) continue; // Za krótki, żeby rozpoznać format.
        expect(latin1(out)).not.toContain("GPSLatitude");
        expect(readExif(out).geo).toBeUndefined();
      }
    }
  });
});
