import { afterEach, describe, expect, it, vi } from "vitest";
import { addPdfFonts, PDF_FONT } from "./pdfType";

const doc = () => ({ addFileToVFS: vi.fn(), addFont: vi.fn() });
const serve = (r: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(r));
afterEach(() => vi.unstubAllGlobals());

describe("czcionki PDF", () => {
  it("pobiera je zwykłym `fetch` (service worker poda je bez sieci) i oddaje jsPDF jako base64", async () => {
    serve(async () => new Response(new Uint8Array([0, 1, 0, 0, 9])));
    const d = doc();
    await addPdfFonts(d as never);
    expect(d.addFileToVFS.mock.calls).toEqual([["protokol-regular.ttf", "AAEAAAk="], ["protokol-bold.ttf", "AAEAAAk="]]);
    expect(d.addFont.mock.calls.map((c) => c.slice(0, 4))).toEqual([["protokol-regular.ttf", PDF_FONT, "normal", 400], ["protokol-bold.ttf", PDF_FONT, "normal", 700]]);
  });

  it.each<[string, () => Promise<Response>]>([
    ["strona aplikacji zamiast pliku", async () => new Response("<!doctype html>")],
    ["brak sieci", async () => { throw new TypeError("Failed to fetch"); }],
  ])("%s: zostaje adres, jsPDF próbuje sam", async (_n, r) => {
    serve(r);
    const d = doc();
    await addPdfFonts(d as never);
    expect(d.addFileToVFS).not.toHaveBeenCalled();
    expect(d.addFont.mock.calls.every((c) => c[0] instanceof URL)).toBe(true);
  });
});
