import { beforeEach, describe, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { clear, createStore, entries, keys, set } from "idb-keyval";

const storePhoto = vi.fn<(f: File) => Promise<string | null>>();
const attachPhotoEntry = vi.fn<(ref: string, site: string, extra?: { once?: boolean }) => string>();
const placePhoto = vi.fn<(ref: string, item: unknown) => string>(() => "ok");
vi.mock("./photoEntry", () => ({
  storePhoto: (f: File) => storePhoto(f),
  photoSiteId: (name: string) => `id:${name}`,
  attachPhotoEntry: (ref: string, site: string, extra?: { once?: boolean }) => attachPhotoEntry(ref, site, extra),
  placePhoto: (ref: string, item: unknown) => placePhoto(ref, item),
}));

const setSite = vi.fn();
vi.mock("@/lib/study/store", () => ({ setSite: (n: string) => setSite(n) }));

const { cancelQueuedPhoto, enqueuePhoto, guardPhoto, listQueuedPhotos, photoQueueIdle, resetPhotoQueueForTests, resumePhotoQueue, setPhotoQueueReporter } = await import("./photoQueue");

const db = createStore("kaczy-photo-queue", "photos");
const file = (name = "z.jpg") => new File([new Uint8Array([1, 2, 3])], name, { type: "image/jpeg" });

beforeEach(async () => {
  resetPhotoQueueForTests();
  await clear(db);
  storePhoto.mockReset().mockResolvedValue("a".repeat(64));
  attachPhotoEntry.mockReset().mockReturnValue("ok");
});

describe("ochrona zdjęcia zapisywanego przez ekran (1.4)", () => {
  it("po udanym zapisie plik znika, w trakcie nikt go nie bierze drugi raz", async () => {
    const release = await guardPhoto(file(), { site: "Lipowa 5", target: { draft: true } });
    expect(await keys(db)).toHaveLength(1);
    expect(await resumePhotoQueue({ now: true })).toBe(0);
    expect(await release("saved")).toBe(false);
    expect(await keys(db)).toHaveLength(0);
  });

  it("po błędzie plik czeka, a ponowienie oddaje go z celem, bez zmiany bieżącej budowy", async () => {
    setSite.mockReset();
    const release = await guardPhoto(new NodeBlob([new Uint8Array([1])], { type: "image/jpeg" }) as unknown as Blob, { site: "", target: { point: "p1" }, caption: "Łazienka" });
    expect(await release("failed")).toBe(true);
    expect(await resumePhotoQueue({ now: true })).toBe(1);
    await photoQueueIdle();
    expect(placePhoto).toHaveBeenCalledWith("a".repeat(64), expect.objectContaining({ target: { point: "p1" }, caption: "Łazienka" }));
    expect(attachPhotoEntry).not.toHaveBeenCalled();
    expect(setSite).not.toHaveBeenCalled();
    expect(await keys(db)).toHaveLength(0);
  });
});

describe("kolejka zdjęć (R4.2)", () => {
  it("wraca przed zmniejszeniem, potem zapisuje w tle i czyści kolejkę", async () => {
    let release!: (v: string) => void;
    storePhoto.mockReturnValue(new Promise((r) => { release = r; }));
    const report = vi.fn();
    setPhotoQueueReporter(report);
    await enqueuePhoto(file(), "Lipowa 5");
    expect(await keys(db)).toHaveLength(1);
    expect(report).not.toHaveBeenCalled();
    release("b".repeat(64));
    await photoQueueIdle();
    expect(attachPhotoEntry).toHaveBeenCalledWith("b".repeat(64), "Lipowa 5", expect.objectContaining({ once: false }));
    expect(setSite).toHaveBeenCalledWith("Lipowa 5");
    expect(report).toHaveBeenCalledWith("ok", expect.objectContaining({ site: "Lipowa 5" }), undefined, false);
    expect(await keys(db)).toHaveLength(0);
  });

  it("zdjęcia idą po kolei, w kolejności wyboru", async () => {
    const order: string[] = [];
    storePhoto.mockImplementation(async (f) => { order.push(f.name); return "c".repeat(64); });
    await enqueuePhoto(file("1.jpg"), "A");
    await enqueuePhoto(file("2.jpg"), "A");
    await photoQueueIdle();
    expect(order).toEqual(["1.jpg", "2.jpg"]);
  });

  it("błąd zapisu zostawia zdjęcie w kolejce; ponowienie je dokańcza", async () => {
    storePhoto.mockRejectedValueOnce(new Error("QuotaExceeded"));
    const report = vi.fn();
    setPhotoQueueReporter(report);
    await enqueuePhoto(file(), "Lipowa 5");
    await photoQueueIdle();
    expect(report).toHaveBeenCalledWith("error", expect.anything(), expect.any(Error), true);
    expect(await keys(db)).toHaveLength(1);

    // Nowe uruchomienie aplikacji: kolejka tej karty jest pusta, plik czeka w bazie.
    resetPhotoQueueForTests();
    // jsdom klonuje swój `File` do bazy jako pusty obiekt; przeglądarka zapisuje plik. Podstawiamy Blob z Node.
    const [[key, row]] = await entries(db);
    await set(key, { ...(row as object), file: new NodeBlob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), at: Date.now() - 120_000 }, db);
    expect(await resumePhotoQueue()).toBe(1);
    await photoQueueIdle();
    expect(attachPhotoEntry).toHaveBeenCalledTimes(1);
    // Ponowienie po przerwie: czas zrobienia zdjęcia zostaje, a powtórka nie dubluje wpisu.
    expect(attachPhotoEntry).toHaveBeenCalledWith(expect.any(String), "Lipowa 5", expect.objectContaining({ once: true, at: expect.any(Number) }));
    expect(await keys(db)).toHaveLength(0);
  });

  it("po błędzie ta sama karta ponawia zdjęcie; świeżych z innej karty nie bierze", async () => {
    storePhoto.mockRejectedValueOnce(new Error("QuotaExceeded"));
    await enqueuePhoto(file(), "Lipowa 5");
    await photoQueueIdle();
    // Świeże (< 1 min) — mogą być w toku w innej karcie.
    expect(await resumePhotoQueue()).toBe(0);
    const [[key, row]] = await entries(db);
    await set(key, { ...(row as object), file: new NodeBlob([new Uint8Array([1])]), at: Date.now() - 120_000 }, db);
    expect(await resumePhotoQueue()).toBe(1);
    await photoQueueIdle();
    expect(await keys(db)).toHaveLength(0);
  });

  it("„Ponów” (now) bierze świeże zdjęcie po błędzie i podaje przyczynę w raporcie (P0.3)", async () => {
    const quota = Object.assign(new Error("pełno"), { name: "QuotaExceededError" });
    storePhoto.mockRejectedValueOnce(quota);
    const report = vi.fn();
    setPhotoQueueReporter(report);
    await enqueuePhoto(file(), "Lipowa 5");
    await photoQueueIdle();
    expect(report).toHaveBeenCalledWith("error", expect.anything(), quota, true);
    // jsdom zapisuje swój `File` jako pusty obiekt — podstawiamy Blob z Node, czas zostaje świeży.
    const [[key, row]] = await entries(db);
    await set(key, { ...(row as object), file: new NodeBlob([new Uint8Array([1])]) }, db);
    expect(await resumePhotoQueue()).toBe(0);
    expect(await resumePhotoQueue({ now: true })).toBe(1);
    await photoQueueIdle();
    expect(report).toHaveBeenLastCalledWith("ok", expect.anything(), undefined, false);
    expect(await keys(db)).toHaveLength(0);
  });

  it("pominięte świeże zdjęcie wraca samo, gdy skończy minutę — jeden zegar mimo kilku wejść do Pracy", async () => {
    storePhoto.mockRejectedValueOnce(new Error("przerwane"));
    await enqueuePhoto(file(), "Lipowa 5");
    await photoQueueIdle();
    resetPhotoQueueForTests();
    const [[key, row]] = await entries(db);
    const queued = { ...(row as object), file: new NodeBlob([new Uint8Array([1])]) };
    await set(key, { ...queued, at: Date.now() - 50_000 }, db);
    const timer = vi.spyOn(globalThis, "setTimeout");
    const cleared = vi.spyOn(globalThis, "clearTimeout");
    try {
      expect(await resumePhotoQueue()).toBe(0);
      expect(await resumePhotoQueue()).toBe(0);
      const waits = timer.mock.calls.flatMap(([fn, ms], i) => (ms !== undefined && ms > 5_000 && ms <= 10_000 ? [{ fn: fn as () => void, id: timer.mock.results[i].value as unknown }] : []));
      expect(waits).toHaveLength(2);
      expect(cleared).toHaveBeenCalledWith(waits[0].id);
      await set(key, { ...queued, at: Date.now() - 61_000 }, db);
      waits[1].fn();
      await vi.waitFor(async () => expect(await keys(db)).toHaveLength(0));
      expect(attachPhotoEntry).toHaveBeenCalledTimes(1);
    } finally {
      timer.mockRestore();
      cleared.mockRestore();
    }
  });

  it("wyjątek poza zapisem nie zatrzymuje następnych zdjęć, a licznik wraca do zera", async () => {
    const request = vi.fn((_name: string, work: () => Promise<unknown>) => work()).mockRejectedValueOnce(new Error("blokada"));
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
    try {
      const report = vi.fn().mockImplementationOnce(() => { throw new Error("komunikat"); });
      const counts: number[] = [];
      setPhotoQueueReporter(report, (n) => counts.push(n));
      await enqueuePhoto(file("1.jpg"), "A");
      await enqueuePhoto(file("2.jpg"), "A");
      await photoQueueIdle();
      expect(report).toHaveBeenNthCalledWith(1, "error", expect.anything(), expect.any(Error), true);
      expect(report).toHaveBeenNthCalledWith(2, "ok", expect.anything(), undefined, false);
      expect(counts.at(-1)).toBe(0);
      // Pierwsze zostaje w bazie i nie jest już „w toku” — „Ponów” może je wziąć.
      expect(await keys(db)).toHaveLength(1);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  });

  it("licznik idzie w górę przy przyjęciu i wraca do zera", async () => {
    const counts: number[] = [];
    setPhotoQueueReporter(() => {}, (n) => counts.push(n));
    await enqueuePhoto(file("1.jpg"), "A");
    await enqueuePhoto(file("2.jpg"), "A");
    await photoQueueIdle();
    expect(counts).toEqual([1, 2, 1, 0]);
  });

  it("B4: zdjęcie, którego telefon nie zmniejszył, zostaje w kolejce; samo się nie ponawia, „Ponów” je bierze", async () => {
    storePhoto.mockResolvedValueOnce(null);
    const report = vi.fn();
    setPhotoQueueReporter(report);
    await enqueuePhoto(file(), "Lipowa 5");
    await photoQueueIdle();
    expect(report).toHaveBeenCalledWith("too-big", expect.anything(), undefined, true);
    expect(attachPhotoEntry).not.toHaveBeenCalled();
    const [[key, row]] = await entries(db);
    await set(key, { ...(row as object), file: new NodeBlob([new Uint8Array([1])]), at: Date.now() - 120_000 }, db);
    expect(await listQueuedPhotos()).toEqual([expect.objectContaining({ key, state: "unreadable" })]);
    expect(await resumePhotoQueue()).toBe(0);
    expect(await resumePhotoQueue({ now: true })).toBe(1);
    await photoQueueIdle();
    expect(attachPhotoEntry).toHaveBeenCalledTimes(1);
    expect(await keys(db)).toHaveLength(0);
  });

  it("ponowienie nie bierze drugi raz zdjęcia, które ta karta już przetwarza", async () => {
    await enqueuePhoto(file(), "Lipowa 5");
    expect(await resumePhotoQueue()).toBe(0);
    await photoQueueIdle();
    expect(storePhoto).toHaveBeenCalledTimes(1);
  });

  it("B2.6: ekran kolejki — nieudane zdjęcie na liście jako „stalled”, „Anuluj” usuwa je z bazy", async () => {
    storePhoto.mockRejectedValueOnce(new Error("QuotaExceeded"));
    await enqueuePhoto(file(), "Lipowa 5");
    await photoQueueIdle();
    resetPhotoQueueForTests();
    const [[key, row]] = await entries(db);
    await set(key, { ...(row as object), file: new NodeBlob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }) }, db);
    expect(await listQueuedPhotos()).toEqual([expect.objectContaining({ key, site: "Lipowa 5", size: 3, state: "stalled" })]);
    expect(await cancelQueuedPhoto(key as string)).toBe(true);
    expect(await listQueuedPhotos()).toEqual([]);
    expect(await resumePhotoQueue({ now: true })).toBe(0);
  });
});
