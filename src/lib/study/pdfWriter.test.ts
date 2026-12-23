import { describe, expect, it } from "vitest";
import { dataUrlToBytes } from "@/lib/imageStore";
import { cleanJpeg, jpegWithGps } from "@/test/fixtures/photoMeta";
import { blobToDataUrl } from "./pdfWriter";

describe("blobToDataUrl — zdjęcia do PDF", () => {
  it("D8: jsPDF osadza JPEG bajt w bajt, więc zdjęcie idzie do niego bez GPS", async () => {
    const url = await blobToDataUrl(new Blob([jpegWithGps()], { type: "image/jpeg" }));
    expect(url.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(dataUrlToBytes(url).bytes).toEqual(cleanJpeg());
  });
});
