import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sniffVector } from "./vectorSniff";
import { planFileKind } from "./imageImport";

const enc = (s: string) => new TextEncoder().encode(s);

describe("rozpoznanie rysunku po bajtach", () => {
  it("PDF — także z bajtami przed nagłówkiem", () => {
    expect(sniffVector(enc("%PDF-1.7\n%âãÏÓ\n1 0 obj"))).toBe("pdf");
    expect(sniffVector(enc(`${" ".repeat(300)}%PDF-1.4\n`))).toBe("pdf");
  });

  it("DWG, DXF tekstowy (z CRLF i BOM) i binarny", () => {
    expect(sniffVector(enc("AC1032\0\0\0\0"))).toBe("dwg");
    expect(sniffVector(enc("AC1015abc"))).toBe("dwg");
    expect(sniffVector(enc("  0\nSECTION\n  2\nHEADER\n"))).toBe("dxf");
    expect(sniffVector(enc("0\r\nSECTION\r\n2\r\nENTITIES\r\n"))).toBe("dxf");
    expect(sniffVector(enc("﻿  0\nSECTION\n"))).toBe("dxf");
    expect(sniffVector(enc("AutoCAD Binary DXF\r\n\x1a\0"))).toBe("dxf-binary");
    // Komentarze (kod 999) przed pierwszą sekcją — tak zaczyna plik np. ODA File Converter.
    expect(sniffVector(enc("999\nODA File Converter\n  0\nSECTION\n"))).toBe("dxf");
    expect(sniffVector(enc("999\r\nraz\r\n999\r\ndwa\r\n0\r\nSECTION\r\n"))).toBe("dxf");
    expect(sniffVector(enc("999\nkomentarz bez sekcji\n  2\nHEADER\n"))).toBeNull();
  });

  it("pusty, ucięty i obcy plik — nic", () => {
    expect(sniffVector(new Uint8Array())).toBeNull();
    expect(sniffVector(enc("%PD"))).toBeNull();
    expect(sniffVector(enc("%PDF-"))).toBeNull();
    expect(sniffVector(enc("\x89PNG\r\n\x1a\n"))).toBeNull();
    expect(sniffVector(enc("<html><body>%PDF</body>"))).toBeNull();
    expect(sniffVector(enc("AC9999"))).toBeNull();
    expect(sniffVector(enc("0\nSECTIONX\n"))).toBeNull();
  });

  it("dowolne bajty nie wywracają rozpoznania", () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 3000 }), (bytes) => {
      const kind = sniffVector(bytes);
      expect(kind === null || ["pdf", "dwg", "dxf", "dxf-binary"].includes(kind)).toBe(true);
    }));
  });
});

describe("rodzaj pliku planu (planFileKind)", () => {
  // Blob w jsdom nie ma `arrayBuffer` — wystarczy to, czego używa `planFileKind` (`slice` + `arrayBuffer`).
  const file = (parts: (string | Uint8Array)[]) => {
    const bytes = new Uint8Array(parts.flatMap((p) => [...(typeof p === "string" ? enc(p) : p)]));
    return { slice: (a: number, b: number) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }) } as unknown as File;
  };
  const pngHead = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0]);

  it("obraz ma pierwszeństwo: PNG z „%PDF-” w metadanych to obraz, nie PDF", async () => {
    expect(await planFileKind(file([pngHead, "tEXtXMP %PDF-1.7 w opisie"]))).toBe("image");
  });

  it("PDF, DWG i DXF po bajtach; nieznany plik idzie ścieżką obrazu (błąd „type”)", async () => {
    expect(await planFileKind(file(["%PDF-1.7\n"]))).toBe("pdf");
    expect(await planFileKind(file(["AC1032\0\0"]))).toBe("dwg");
    expect(await planFileKind(file(["999\nkomentarz\n0\nSECTION\n"]))).toBe("dxf");
    expect(await planFileKind(file(["zwykły tekst"]))).toBe("image");
  });
});
