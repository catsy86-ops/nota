import { describe, expect, it } from "vitest";
import { isPhotoOnly, photoSeriesTarget, PHOTO_SERIES_MS, splitPhotoEntry } from "./photoSeries";
import type { JournalEntry } from "./journalEntry";

const NOW = 1_800_000_000_000;
const e = (id: string, over: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id, at: NOW - 60_000, added: NOW - 60_000, kind: "ok", topic: null, text: "", site: "Lipowa 5", siteId: "lipowa-5", checked: [], images: ["a"], ...over });

describe("serie zdjęć (P1.3)", () => {
  it("dopisuje do ostatniego wpisu-zdjęcia tej budowy w ciągu 10 minut", () => {
    expect(photoSeriesTarget([e("x")], "lipowa-5", undefined, NOW)?.id).toBe("x");
    expect(photoSeriesTarget([e("x", { added: NOW - PHOTO_SERIES_MS - 1 })], "lipowa-5", undefined, NOW)).toBeNull();
    expect(photoSeriesTarget([e("x")], "polna-2", undefined, NOW)).toBeNull();
  });

  it("tylko ostatni wpis budowy i tylko „samo zdjęcie” z miejscem", () => {
    expect(photoSeriesTarget([e("x"), e("y", { text: "Opis", added: NOW - 1000 })], "lipowa-5", undefined, NOW)).toBeNull();
    expect(photoSeriesTarget([e("x", { images: ["1", "2", "3", "4", "5"] })], "lipowa-5", undefined, NOW)).toBeNull();
    expect(photoSeriesTarget([e("x", { stage: "zakrycie" })], "lipowa-5", undefined, NOW)).toBeNull();
    expect(photoSeriesTarget([e("x", { by: "Ola" })], "lipowa-5", "Jan", NOW)).toBeNull();
  });

  it("isPhotoOnly odrzuca wpisy z treścią, materiałem, punktem, podpisem", () => {
    expect(isPhotoOnly(e("x"))).toBe(true);
    for (const over of [{ kind: "problem" as const }, { point: "p1" }, { fittings: [{ name: "Kolano 16", qty: 1 }] }, { captions: { a: "przed" } }, { images: [] }]) {
      expect(isPhotoOnly(e("x", over as Partial<JournalEntry>))).toBe(false);
    }
  });

  it("rozdzielenie: pierwsze zdjęcie zostaje, reszta to nowe wpisy w kolejności serii", () => {
    let n = 0;
    const r = splitPhotoEntry(e("x", { images: ["a", "b", "c"] }), () => `n${++n}`)!;
    expect(r.kept.images).toEqual(["a"]);
    expect(r.added.map((x) => [x.id, x.images[0], x.at - r.kept.at])).toEqual([["n1", "b", 1], ["n2", "c", 2]]);
    expect(splitPhotoEntry(e("x"), () => "n")).toBeNull();
    expect(splitPhotoEntry(e("x", { images: ["a", "b"], text: "Opis" }), () => "n")).toBeNull();
    expect(splitPhotoEntry(e("x", { images: ["a", "b"], fittings: [{ name: "kolano 16", qty: 4 }] }), () => "n")).toBeNull();
  });
});
