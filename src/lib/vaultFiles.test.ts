/** K6.1 planu Skarbca krypto (§4.2–4.3, testy z §6 pkt 10 i 10a): format `NV1`, limity, manifest. */
import { describe, expect, it } from "vitest";
import { sha256Hex } from "./imageStore";
import { toB64u } from "./vault";
import {
  MAX_VAULT_FILE_BYTES, MAX_VAULT_FILES_PER_NOTE, VAULT_FILE_OVERHEAD, canPreviewVaultFile, cleanVaultFileName, decryptVaultFile,
  encryptVaultFile, isVaultBlobSyncable, isVaultFileBlob, manifestBlobRefs, parseVaultManifest, vaultFileBlobType, vaultFileToBlob,
  vaultFilesTotalBytes, vaultPreviewType, vaultThumbToBlob,
} from "./vaultFiles";

const bytes = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const REF = "a".repeat(64);
const CEK = "B".repeat(43);
const RLO = String.fromCharCode(0x202e);
const entry = (over: Record<string, unknown> = {}) => ({ blob: REF, cek: CEK, name: "skan.pdf", mime: "application/pdf", size: 10, ...over });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

describe("format NV1 (K6.1)", () => {
  it("obieg szyfruj–odszyfruj; blob = plik + 31 B, ref = SHA-256 blobu", async () => {
    const plain = bytes("treść pliku ąę");
    const enc = await encryptVaultFile(plain);
    expect(enc.bytes.length).toBe(plain.length + 31);
    expect(VAULT_FILE_OVERHEAD).toBe(31);
    expect(text(enc.bytes.subarray(0, 3))).toBe("NV1");
    expect(enc.ref).toBe(await sha256Hex(enc.bytes));
    expect(enc.cek).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isVaultFileBlob(enc.bytes)).toBe(true);
    expect(text(await decryptVaultFile(enc.bytes, enc.cek, { ref: enc.ref, size: plain.length }))).toBe("treść pliku ąę");
  });

  it("wektor: blob złożony niezależnie (AES-GCM, AAD notki:file:v1) daje się odszyfrować", async () => {
    const cek = new Uint8Array(32).map((_, i) => i);
    const iv = new Uint8Array(12).map((_, i) => 0xa0 + i);
    const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bytes("notki:file:v1") }, key, bytes("wektor")));
    const blob = new Uint8Array([...bytes("NV1"), ...iv, ...ct]);
    expect(text(await decryptVaultFile(blob, toB64u(cek)))).toBe("wektor");
    // Inne AAD → odrzucone.
    const ct2 = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bytes("notki:file:v2") }, key, bytes("wektor")));
    await expect(decryptVaultFile(new Uint8Array([...bytes("NV1"), ...iv, ...ct2]), toB64u(cek))).rejects.toMatchObject({ code: "decrypt-failed" });
  });

  it("ten sam plik dwa razy daje różne bloby i klucze", async () => {
    const a = await encryptVaultFile(bytes("x"));
    const b = await encryptVaultFile(bytes("x"));
    expect(a.ref).not.toBe(b.ref);
    expect(a.cek).not.toBe(b.cek);
  });

  it("zmieniony bajt, obcy klucz, zły nagłówek, skrót, rozmiar, CEK → błąd", async () => {
    const enc = await encryptVaultFile(bytes("dane"));
    const flipped = enc.bytes.slice();
    flipped[flipped.length - 1] ^= 1;
    await expect(decryptVaultFile(flipped, enc.cek)).rejects.toMatchObject({ code: "decrypt-failed" });
    const other = await encryptVaultFile(bytes("dane"));
    await expect(decryptVaultFile(enc.bytes, other.cek)).rejects.toMatchObject({ code: "decrypt-failed" });
    const badMagic = enc.bytes.slice();
    badMagic[2] = 0x32;
    await expect(decryptVaultFile(badMagic, enc.cek)).rejects.toMatchObject({ code: "bad-format" });
    await expect(decryptVaultFile(enc.bytes, enc.cek, { ref: other.ref })).rejects.toMatchObject({ code: "bad-format" });
    await expect(decryptVaultFile(enc.bytes, enc.cek, { size: 5 })).rejects.toMatchObject({ code: "bad-format" });
    await expect(decryptVaultFile(enc.bytes, "krótki")).rejects.toMatchObject({ code: "bad-format" });
    await expect(decryptVaultFile(enc.bytes.subarray(0, 30), enc.cek)).rejects.toMatchObject({ code: "bad-format" });
    // Nieznany rozmiar z manifestu (`null`) nie blokuje odczytu.
    expect(text(await decryptVaultFile(enc.bytes, enc.cek, { size: null }))).toBe("dane");
  });

  it("pusty plik działa; plik ponad limit odrzucony przed szyfrowaniem", async () => {
    const enc = await encryptVaultFile(new Uint8Array(0));
    expect((await decryptVaultFile(enc.bytes, enc.cek)).length).toBe(0);
    expect(MAX_VAULT_FILE_BYTES + VAULT_FILE_OVERHEAD).toBeLessThanOrEqual(20 * 1024 * 1024);
    await expect(encryptVaultFile(new Uint8Array(MAX_VAULT_FILE_BYTES + 1))).rejects.toThrow(RangeError);
  });

  it("isVaultFileBlob: jawny obraz i krótkie bajty to nie NV1", () => {
    expect(isVaultFileBlob(new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new Array(40).fill(0)]))).toBe(false);
    expect(isVaultFileBlob(bytes("NV1"))).toBe(false);
  });
});

describe("manifest (K6.1, §6 pkt 10a)", () => {
  it("poprawny wpis przechodzi, z miniaturą", () => {
    const thumb = { blob: "b".repeat(64), cek: CEK };
    const { files, dropped } = parseVaultManifest([entry({ thumb })]);
    expect(dropped).toBe(0);
    expect(files).toEqual([{ ...entry(), thumb }]);
    expect(manifestBlobRefs(files)).toEqual([REF, "b".repeat(64)]);
  });

  it("wpis bez poprawnego blob albo cek pominięty, pozostałe działają", () => {
    const bad = [entry({ blob: "A".repeat(64) }), entry({ cek: "x" }), entry({ blob: undefined }), null, "napis", []];
    const good = entry({ blob: "c".repeat(64) });
    const { files, dropped } = parseVaultManifest([...bad, good]);
    expect(files).toEqual([good]);
    expect(dropped).toBe(bad.length);
  });

  it("wpis z kluczem nie jest odrzucany za nazwę, typ ani rozmiar — dostaje wartości zastępcze (M-1)", () => {
    const odd = [
      entry({ blob: "1".repeat(64), name: "../etc" }), entry({ blob: "2".repeat(64), name: "" }), entry({ blob: "3".repeat(64), name: `plik${RLO}gpj.exe` }),
      entry({ blob: "4".repeat(64), mime: "a/".padEnd(101, "b") }), entry({ blob: "5".repeat(64), mime: "Text/HTML; x" }),
      entry({ blob: "6".repeat(64), size: -1 }), entry({ blob: "7".repeat(64), size: MAX_VAULT_FILE_BYTES + 1 }),
    ];
    const { files, dropped } = parseVaultManifest(odd);
    expect(dropped).toBe(0);
    expect(files.map((f) => f.name)).toEqual(["..etc", "plik", "plikgpj.exe", "skan.pdf", "skan.pdf", "skan.pdf", "skan.pdf"]);
    expect(files[3].mime).toBe("application/octet-stream");
    expect(files[4].mime).toBe("application/octet-stream");
    expect(files[5].size).toBeNull();
    expect(files[6].size).toBeNull();
  });

  it("raw zachowuje nieznane pola i wpisy ponad limit do ponownego zapisu (M-1)", () => {
    const many = Array.from({ length: 25 }, (_, i) => entry({ blob: i.toString(16).padStart(64, "0"), x: i }));
    const { files, raw, dropped } = parseVaultManifest([entry(), entry(), ...many]);
    expect(files.length).toBe(MAX_VAULT_FILES_PER_NOTE);
    expect(dropped).toBe(27 - MAX_VAULT_FILES_PER_NOTE);
    expect(raw).toHaveLength(27);
    expect(raw[26]).toMatchObject({ x: 24 });
    expect(parseVaultManifest(Array(100).fill(entry())).raw).toHaveLength(64);
  });

  it("zła miniatura nie unieważnia pliku; miniatura równa plikowi odrzucona", () => {
    expect(parseVaultManifest([entry({ thumb: { blob: "z", cek: CEK } })]).files[0].thumb).toBeUndefined();
    expect(parseVaultManifest([entry({ thumb: { blob: REF, cek: CEK } })]).files[0].thumb).toBeUndefined();
  });

  it("brak pola to pusty manifest bez odrzuceń; nie-tablica liczona jako odrzucenie", () => {
    expect(parseVaultManifest(undefined)).toEqual({ files: [], raw: [], dropped: 0 });
    expect(parseVaultManifest({})).toEqual({ files: [], raw: [], dropped: 1 });
  });

  it("łączny rozmiar liczy nieznany rozmiar jako limit pliku", () => {
    const { files } = parseVaultManifest([entry({ size: 100 }), entry({ blob: "d".repeat(64), size: -5 })]);
    expect(vaultFilesTotalBytes(files)).toBe(100 + MAX_VAULT_FILE_BYTES);
  });

  it("cleanVaultFileName usuwa sterujące, separatory, znaki kierunku i zerowej szerokości; przycina do 120 (L-1)", () => {
    expect(cleanVaultFileName(" a/b\\c\u0007.pdf ")).toBe("abc.pdf");
    expect(cleanVaultFileName(`x${RLO}exe.jpg`)).toBe("xexe.jpg");
    expect(cleanVaultFileName("a\u200fb\ufeffc\u200bd\u2028e")).toBe("abcde");
    expect(cleanVaultFileName("👨\u200d👩")).toBe("👨\u200d👩");
    expect(cleanVaultFileName("x".repeat(200))!.length).toBe(120);
    // Para surogatów rozcięta na granicy 120 znaków.
    const cut = cleanVaultFileName("x".repeat(119) + "😀")!;
    expect(cut).toBe("x".repeat(119));
    expect(cleanVaultFileName("..")).toBeNull();
    expect(cleanVaultFileName("/")).toBeNull();
    expect(cleanVaultFileName(5)).toBeNull();
    expect(parseVaultManifest([entry({ name: "a\ud800b" })]).files[0].name).toBe("ab");
  });
});

describe("typ i synchronizacja (K6.1, §4.3, KR-3)", () => {
  it("podgląd tylko dla listy dozwolonej; html i svg tylko do pobrania", () => {
    for (const t of ["image/png", "IMAGE/JPEG", "image/webp", "image/gif", "application/pdf"]) expect(canPreviewVaultFile(t)).toBe(true);
    for (const t of ["text/html", "image/svg+xml", "application/xhtml+xml", "text/plain", "", 42, "image/png;x=1"]) {
      expect(vaultFileBlobType(t)).toBe("application/octet-stream");
    }
  });

  it("typ podglądu wymaga zgodnej sygnatury bajtów (L-5)", () => {
    expect(vaultPreviewType("image/png", PNG)).toBe("image/png");
    expect(vaultPreviewType("image/png", bytes("<html>"))).toBe("application/octet-stream");
    expect(vaultPreviewType("application/pdf", bytes("%PDF-1.7"))).toBe("application/pdf");
    expect(vaultPreviewType("image/jpeg", PNG)).toBe("application/octet-stream");
    expect(vaultPreviewType("image/webp", bytes("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(vaultPreviewType("text/html", bytes("<html>"))).toBe("application/octet-stream");
    expect(vaultFileToBlob({ mime: "image/png" }, bytes("<svg/>")).type).toBe("application/octet-stream");
    expect(vaultFileToBlob({ mime: "image/png" }, PNG).type).toBe("image/png");
    expect(vaultThumbToBlob(PNG).type).toBe("application/octet-stream");
    expect(vaultThumbToBlob(bytes("RIFF\0\0\0\0WEBP")).type).toBe("image/webp");
  });

  it("synchronizacja z długości blobu: do 2 MB pliku jedzie, powyżej zostaje lokalnie (L-4)", () => {
    expect(isVaultBlobSyncable(2 * 1024 * 1024 + VAULT_FILE_OVERHEAD)).toBe(true);
    expect(isVaultBlobSyncable(2 * 1024 * 1024 + VAULT_FILE_OVERHEAD + 1)).toBe(false);
    expect(isVaultBlobSyncable(10)).toBe(false);
    expect(isVaultBlobSyncable(1.5)).toBe(false);
  });
});
