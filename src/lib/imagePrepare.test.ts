import { File as NodeFile } from "node:buffer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gifHeader, jpegHeader, pngHeader } from "@/test/imageHeaders";
import { fitWithin, pixelLimitNotice, prepareImage, prepareImageOrReason } from "./imagePrepare";

describe("fitWithin", () => {
  it("nie powiększa i zachowuje proporcje", () => {
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(1000, 5000, 1000)).toEqual({ width: 200, height: 1000 });
  });
});

describe("prepareImage", () => {
  it("małe pliki przechodzą bez zmian", async () => {
    const f = new File([new Uint8Array(100)], "a.png", { type: "image/png" });
    expect(await prepareImage(f)).toBe(f);
  });

  it("zbyt duży GIF nie jest przekodowywany", async () => {
    const f = new File([new Uint8Array(3000)], "a.gif", { type: "image/gif" });
    expect(await prepareImage(f, 1000)).toBeNull();
  });
});

describe("limit pikseli przed dekodowaniem", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubDecoder = () => {
    const decode = vi.fn(async () => ({ width: 1, height: 1, close: () => undefined }));
    vi.stubGlobal("createImageBitmap", decode);
    return decode;
  };
  // jsdom nie ma `Blob.arrayBuffer`; plik z Node zachowuje się jak w przeglądarce.
  const file = (bytes: Uint8Array, type: string) => new NodeFile([bytes], "obraz", { type }) as unknown as File;

  it.each([
    ["PNG 30000×30000", pngHeader(30_000, 30_000), "image/png"],
    ["JPEG 30000×30000", jpegHeader(30_000, 30_000), "image/jpeg"],
    ["JPEG z wymiarami za 150 KB metadanych", jpegHeader(30_000, 30_000, 150_000), "image/jpeg"],
    ["GIF 60000×60000", gifHeader(60_000, 60_000), "image/gif"],
    ["PNG podpisany jako GIF", pngHeader(30_000, 30_000), "image/gif"],
  ])("%s jest odrzucany bez dekodowania", async (_name, bytes, type) => {
    const decode = stubDecoder();
    expect(await prepareImageOrReason(file(bytes, type))).toEqual({ ok: false, reason: "pixels" });
    expect(await prepareImage(file(bytes, type))).toBeNull();
    expect(decode).not.toHaveBeenCalled();
  });

  it.each([
    ["12 Mpx", jpegHeader(4000, 3000), "image/jpeg"],
    ["50 Mpx", jpegHeader(8160, 6144), "image/jpeg"],
    ["108 Mpx z dużymi metadanymi", jpegHeader(12_000, 9000, 150_000), "image/jpeg"],
    ["długi zrzut strony", pngHeader(1080, 40_000), "image/png"],
    ["uszkodzony PNG", pngHeader(30_000, 30_000).slice(0, 18), "image/png"],
    ["uszkodzony JPEG", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]), "image/jpeg"],
    ["HEIC (nieznane wymiary)", new TextEncoder().encode("\0\0\0\x18ftypheic\0\0\0\0mif1heic"), "image/heic"],
  ])("%s trafia do dekodera jak dotąd", async (_name, bytes, type) => {
    const decode = stubDecoder();
    const f = file(bytes, type);
    expect(await prepareImageOrReason(f)).toEqual({ ok: true, blob: f });
    expect(decode).toHaveBeenCalledOnce();
  });

  it("uszkodzony plik, którego dekoder nie otwiera, ma inny powód niż limit pikseli", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new Error("decode"); }));
    expect(await prepareImageOrReason(file(pngHeader(10, 10).slice(0, 18), "image/png"))).toEqual({ ok: false, reason: "unfit" });
  });

  it("SVG przechodzi bez zmian", async () => {
    const f = file(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="90000" height="90000"/>'), "image/svg+xml");
    expect(await prepareImage(f)).toBe(f);
  });

  it("komunikat: odmiana i dopisek o pozostałych plikach", () => {
    expect(pixelLimitNotice(1, false)).toEqual(["Obrazek ma za dużo pikseli (limit 120 Mpx)", { description: "Zmniejsz go i dodaj ponownie." }]);
    expect(pixelLimitNotice(2, true)).toEqual(["2 obrazki mają za dużo pikseli (limit 120 Mpx)", { description: "Zmniejsz je i dodaj ponownie. Pozostałe zostały dodane." }]);
    expect(pixelLimitNotice(5, false)[0]).toBe("5 obrazków ma za dużo pikseli (limit 120 Mpx)");
  });
});
