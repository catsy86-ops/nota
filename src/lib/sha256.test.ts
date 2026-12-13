import { describe, expect, it } from "vitest";
import { sha256Hex, toHex } from "./sha256";

const ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("sha256Hex", () => {
  it("napis, bajty i ArrayBuffer dają ten sam skrót (wektor FIPS 180-2)", async () => {
    const bytes = new TextEncoder().encode("abc");
    expect(await sha256Hex("abc")).toBe(ABC);
    expect(await sha256Hex(bytes)).toBe(ABC);
    expect(await sha256Hex(bytes.buffer as ArrayBuffer)).toBe(ABC);
  });

  it("napis liczony jako UTF-8", async () => {
    expect(await sha256Hex("ż")).toBe(await sha256Hex(new Uint8Array([0xc5, 0xbc])));
  });
});

describe("toHex", () => {
  it("dwie małe cyfry na bajt, z zerem wiodącym", () => {
    expect(toHex(new Uint8Array([0, 10, 255]))).toBe("000aff");
  });
});
