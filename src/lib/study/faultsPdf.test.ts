import { describe, expect, it } from "vitest";
import { dataUrlToBytes } from "@/lib/imageStore";
import { jpegWithGps, latin1, XMP_MARK } from "@/test/fixtures/photoMeta";
import { FAULT_PDF_PHOTO_MAX_SIDE, faultPhotoUrls, missingFaultPhotos } from "./faultsPdf";

const row = (before: string[], after: string[] = []) => ({ no: 1, title: "", meta: "", before, after });

describe("zdjęcia w PDF usterek (D11 audytu Pracy 2026-12-23)", () => {
  it("każde zdjęcie jest zmniejszane, po jednym naraz", async () => {
    let busy = 0, most = 0;
    const sides: (number | undefined)[] = [];
    const read = async () => { most = Math.max(most, ++busy); return { bytes: new Uint8Array(5000).buffer, type: "image/jpeg" }; };
    const shrink = async (_: Blob, max?: number) => { sides.push(max); await Promise.resolve(); busy--; return new Blob([new Uint8Array(10)], { type: "image/jpeg" }); };
    const photos = await faultPhotoUrls({ open: [row(["a", "b"], ["c"])], fixed: [row([], ["d"])] }, read, shrink);
    expect([...photos.keys()]).toEqual(["a", "b", "c", "d"]);
    expect([...photos.values()].map((u) => dataUrlToBytes(u).bytes.length)).toEqual([10, 10, 10, 10]);
    expect(sides).toEqual(Array(4).fill(FAULT_PDF_PHOTO_MAX_SIDE));
    expect(most).toBe(1);
  });

  it("B8: liczy zdjęcia ponad limit i te, których nie ma na urządzeniu", () => {
    const rows = { open: [row(["a", "b"], ["c"])], fixed: [], skipped: 3 };
    expect(missingFaultPhotos(rows, new Map([["a", "x"], ["c", "x"]]))).toBe(4);
    expect(missingFaultPhotos({ ...rows, skipped: 0 }, new Map([["a", "x"], ["b", "x"], ["c", "x"]]))).toBe(0);
  });

  it("małe zdjęcie (bez miniatury) idzie w oryginale, ale bez GPS; brak bajtów jest pomijany", async () => {
    const read = async (ref: string) => (ref === "brak" ? undefined : { bytes: jpegWithGps().buffer, type: "image/jpeg" });
    const photos = await faultPhotoUrls({ open: [row(["a", "brak"])], fixed: [] }, read, async () => null);
    expect([...photos.keys()]).toEqual(["a"]);
    const out = latin1(dataUrlToBytes(photos.get("a")!).bytes);
    expect(out).not.toContain("Exif");
    expect(out).not.toContain(XMP_MARK);
  });

  it("zdjęcie, którego nie da się odczytać, odpada, a reszta listy zostaje", async () => {
    const read = async (ref: string) => { if (ref === "zepsute") throw new DOMException("uszkodzony rekord", "DataError"); return { bytes: new Uint8Array(10).buffer, type: "image/jpeg" }; };
    expect([...(await faultPhotoUrls({ open: [row(["a", "zepsute", "b"])], fixed: [] }, read, async () => null)).keys()]).toEqual(["a", "b"]);
  });
});
