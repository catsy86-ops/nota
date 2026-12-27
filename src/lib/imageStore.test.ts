import { describe, it, expect, beforeEach, vi } from "vitest";
import { createImageStore, dataUrlToBytes, bytesToDataUrl, isImageRef, GC_GRACE_MS, REVOKE_DELAY_MS } from "./imageStore";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

let store: ReturnType<typeof createImageStore>;

beforeEach(async () => {
  store = createImageStore(`images-test-${crypto.randomUUID()}`);
  await store.resetForTests();
});

describe("imageStore", () => {
  it("round-trips a data URL through bytes", () => {
    const { bytes, type } = dataUrlToBytes(PNG);
    expect(type).toBe("image/png");
    expect(bytesToDataUrl(bytes.slice().buffer, type)).toBe(PNG);
  });

  it("addresses images by SHA-256 of their bytes, so the same image is stored once", async () => {
    const a = await store.putDataUrl(PNG);
    const b = await store.putDataUrl(PNG);
    expect(isImageRef(a)).toBe(true);
    expect(b).toBe(a);
    expect(store.has(a)).toBe(true);
    expect(await store.getDataUrl(a)).toBe(PNG);
  });

  it("survives a fresh instance on the same database", async () => {
    const name = `images-reopen-${crypto.randomUUID()}`;
    const ref = await createImageStore(name).putDataUrl(GIF);
    const reopened = createImageStore(name);
    await reopened.load();
    expect(reopened.has(ref)).toBe(true);
    expect(await reopened.getDataUrl(ref)).toBe(GIF);
  });

  it("rejects bytes that do not match the expected hash (untrusted peer)", async () => {
    const ref = await store.putDataUrl(PNG);
    const { bytes, type } = dataUrlToBytes(GIF);
    await expect(store.putBytes(bytes, type, ref)).rejects.toThrow(/hash/);
    expect(await store.getDataUrl(ref)).toBe(PNG);
  });

  it("ingest turns data URLs into refs, keeps other refs and skips malformed images", async () => {
    const out = await store.ingest([PNG, "0123456789abcdef12", "data:image/png;base64,%%%"]);
    expect(out).toHaveLength(2);
    expect(isImageRef(out[0])).toBe(true);
    expect(out[1]).toBe("0123456789abcdef12");
  });

  it("resolve embeds stored images and leaves unknown refs untouched", async () => {
    const ref = await store.putDataUrl(PNG);
    const missing = "f".repeat(64);
    expect(await store.resolve([ref, missing])).toEqual([PNG, missing]);
  });

  it("notifies listeners when a new image arrives", async () => {
    const seen: string[] = [];
    const off = store.onAdded((h) => seen.push(h));
    const ref = await store.putDataUrl(PNG);
    await store.putDataUrl(PNG); // już jest — bez powiadomienia
    off();
    expect(seen).toEqual([ref]);
  });

  it("Z-6.5: touch odnawia karencję — stary sierota po trwałym usunięciu notatki zostaje", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const old = await store.putDataUrl(GIF);
      vi.setSystemTime(Date.now() + GC_GRACE_MS + 1000);
      await store.touch([old, "0".repeat(64)]);
      expect(await store.collectGarbage(new Set())).toBe(0);
      expect(await store.collectGarbage(new Set(), Date.now() + GC_GRACE_MS + 1)).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("garbage-collects only unreferenced images older than the grace period", async () => {
    const kept = await store.putDataUrl(PNG);
    const orphan = await store.putDataUrl(GIF);
    expect(await store.collectGarbage(new Set([kept]))).toBe(0); // świeży sierota zostaje
    expect(await store.collectGarbage(new Set([kept]), Date.now() + GC_GRACE_MS + 1)).toBe(1);
    expect(store.has(kept)).toBe(true);
    expect(store.has(orphan)).toBe(false);
    expect(await store.getDataUrl(orphan)).toBeUndefined();
  });
});

describe("niezaufane dane obrazu (A03/A04)", () => {
  it("safeMime przepuszcza tylko typ/podtyp", async () => {
    const { safeMime } = await import("./imageStore");
    expect(safeMime("image/PNG")).toBe("image/png");
    expect(safeMime('x" onerror="a')).toBe("application/octet-stream");
    expect(safeMime("text/html;charset=x")).toBe("application/octet-stream");
    expect(safeMime(undefined)).toBe("application/octet-stream");
  });

  it("dataUrlToBytes czyści zły typ MIME", async () => {
    const { dataUrlToBytes } = await import("./imageStore");
    expect(dataUrlToBytes('data:a"b;base64,AAAA').type).toBe("application/octet-stream");
    expect(dataUrlToBytes("data:image/png;base64,AAAA").type).toBe("image/png");
  });

  it("odrzuca obraz od peera ponad limit rozmiaru", async () => {
    const { createImageStore, MAX_PEER_BLOB_BYTES } = await import("./imageStore");
    const { sha256Hex } = await import("./sha256");
    const store = createImageStore(`peer-limit-${crypto.randomUUID()}`);
    const big = new Uint8Array(MAX_PEER_BLOB_BYTES + 1);
    await expect(store.putBytes(big, "image/png", await sha256Hex(big))).rejects.toThrow(/zbyt duży/);
  });

  // B5.5: miniatura obok oryginału. jsdom nie ma createImageBitmap, więc to ścieżka „nie da się” — zawsze oryginał.
  it("miniatura: bez możliwości jej utworzenia daje oryginał i pamięta to (false), a zwolnienie zwalnia oryginał", async () => {
    const ref = await store.putDataUrl(PNG);
    const u1 = await store.acquireThumbUrl(ref);
    const full = await store.acquireUrl(ref);
    expect(u1).toBeTruthy();
    expect(u1).toBe(full); // współdzielony object URL oryginału
    store.releaseThumbUrl(ref);
    store.releaseUrl(ref);
    expect(await store.acquireThumbUrl("a".repeat(64))).toBeNull(); // brak obrazu
  });

  it("adres zwolniony i wzięty znowu w ciągu chwili to ten sam adres; po REVOKE_DELAY_MS jest unieważniany", async () => {
    const ref = await store.putDataUrl(PNG);
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const u1 = await store.acquireUrl(ref);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      store.releaseUrl(ref);
      expect(await store.acquireUrl(ref)).toBe(u1);
      store.releaseUrl(ref);
      vi.advanceTimersByTime(REVOKE_DELAY_MS - 1);
      expect(revoke).not.toHaveBeenCalledWith(u1);
      vi.advanceTimersByTime(1);
      expect(revoke).toHaveBeenCalledWith(u1);
    } finally {
      vi.useRealTimers();
      revoke.mockRestore();
    }
  });

  it("watchUrl: brak obrazu → null, a gdy dotrze — adres; sprzątanie oddaje adres i kończy nasłuch", async () => {
    const seen: (string | null)[] = [];
    const missing = "d".repeat(64);
    const stop = store.watchUrl(missing, (u) => seen.push(u));
    await vi.waitFor(() => expect(seen).toEqual([null]));
    const ref = await store.putDataUrl(PNG);
    const stopReal = store.watchUrl(ref, (u) => seen.push(u));
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]).toMatch(/^blob:/);
    stop();
    stopReal();
  });

  it("większe miniatury mają własny bok i wpis, a odśmiecanie kasuje wszystkie rozmiary", async () => {
    const thumbMod = await import("./imageThumb");
    const make = vi.spyOn(thumbMod, "makeThumbBlob").mockResolvedValue(null);
    try {
      const ref = await store.putDataUrl(PNG);
      const all = async () => { for (const size of [true, "md", "lg"] as const) { await store.acquireThumbUrl(ref, size); store.releaseThumbUrl(ref, size); } };
      await all(); await all();
      expect(make.mock.calls.map((c) => c[2])).toEqual([undefined, 720, 1100]);
      expect(await store.collectGarbage(new Set(), Date.now() + 1000, 0)).toBe(1);
      await store.putDataUrl(PNG);
      await all();
      expect(make).toHaveBeenCalledTimes(6);
    } finally { make.mockRestore(); }
  });

  it("widok z oryginałem (nieudana miniatura) nie zwalnia miniatury innego widoku", async () => {
    const thumbMod = await import("./imageThumb");
    const make = vi.spyOn(thumbMod, "makeThumbBlob").mockRejectedValueOnce(new Error("brak pamięci")).mockResolvedValue(new Blob(["mini"]));
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    try {
      const ref = await store.putBytes(new Uint8Array([7]), "image/jpeg");
      const shown: (string | null)[] = [];
      const stopA = store.watchUrl(ref, (u) => shown.push(u), "md");
      await vi.waitFor(() => expect(shown).toHaveLength(1));
      const stopB = store.watchUrl(ref, (u) => shown.push(u), "md");
      await vi.waitFor(() => expect(shown).toHaveLength(2));
      expect(shown[1]).not.toBe(shown[0]);
      vi.useFakeTimers();
      stopA();
      vi.advanceTimersByTime(600_000);
      expect(revoke.mock.calls.map((c) => c[0])).toEqual([shown[0]]);
      stopB();
    } finally { vi.useRealTimers(); make.mockRestore(); revoke.mockRestore(); }
  });

  it("miniatury powstają najwyżej po dwie naraz, a nieudana próba nie jest zapamiętana", async () => {
    const thumbMod = await import("./imageThumb");
    let now = 0, most = 0;
    const make = vi.spyOn(thumbMod, "makeThumbBlob").mockImplementation(async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      throw new Error("brak pamięci");
    });
    try {
      const refs = await Promise.all([1, 2, 3, 4, 5].map((n) => store.putBytes(new Uint8Array([n]), "image/jpeg")));
      expect((await Promise.all(refs.map((r) => store.acquireThumbUrl(r, "md")))).every(Boolean)).toBe(true);
      expect(most).toBe(2);
      refs.forEach((r) => store.releaseThumbUrl(r, "md"));
      await store.acquireThumbUrl(refs[0], "md");
      expect(make).toHaveBeenCalledTimes(6);
    } finally { make.mockRestore(); }
  });

  it("dużej miniatury nie robimy z GIF-a (straciłby ruch) ani z SVG", async () => {
    const { makeThumbBlob } = await import("./imageThumb");
    const decode = vi.fn(async () => ({ width: 100, height: 100, close: () => {} }));
    vi.stubGlobal("createImageBitmap", decode);
    try {
      for (const type of ["image/svg+xml", "image/gif"]) expect(await makeThumbBlob(new ArrayBuffer(4), type, 720)).toBeNull();
      expect(decode).not.toHaveBeenCalled();
      await makeThumbBlob(new ArrayBuffer(4), "image/jpeg", 720);
      expect(decode).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
  });

  it("warmThumb robi miniaturę z góry — pokazanie już jej nie tworzy; brak obrazu nie rzuca", async () => {
    const thumbMod = await import("./imageThumb");
    const make = vi.spyOn(thumbMod, "makeThumbBlob");
    const ref = await store.putDataUrl(PNG);
    await store.warmThumb(ref);
    expect(make).toHaveBeenCalledTimes(1);
    await store.acquireThumbUrl(ref);
    store.releaseThumbUrl(ref);
    expect(make).toHaveBeenCalledTimes(1);
    await expect(store.warmThumb("b".repeat(64))).resolves.toBeUndefined();
    make.mockRestore();
  });

  it("miniatura: GC kasuje ją razem z oryginałem", async () => {
    const ref = await store.putDataUrl(PNG);
    await store.acquireThumbUrl(ref);
    store.releaseThumbUrl(ref);
    const removed = await store.collectGarbage(new Set(), Date.now() + GC_GRACE_MS + 1);
    expect(removed).toBe(1);
    expect(store.has(ref)).toBe(false);
  });

  // W10: to samo zdjęcie dodane ponownie w trakcie odśmiecania nie może zniknąć.
  it("GC: zdjęcie dodane ponownie podczas sprzątania zostaje", async () => {
    const ref = await store.putDataUrl(PNG);
    const later = Date.now() + GC_GRACE_MS + 1;
    const gc = store.collectGarbage(new Set(), later); // zdjęcie nieużywane i po karencji: kandydat do usunięcia
    const again = store.putDataUrl(PNG); // użytkownik dodaje je ponownie w tej samej chwili
    await Promise.all([gc, again]);
    expect(store.has(ref)).toBe(true);
    expect(await store.getDataUrl(ref)).toBe(PNG);
  });

  it("GC: zdjęcie dodane ponownie tuż po sprzątaniu jest zapisane od nowa", async () => {
    const ref = await store.putDataUrl(PNG);
    await store.collectGarbage(new Set(), Date.now() + GC_GRACE_MS + 1);
    expect(store.has(ref)).toBe(false);
    await store.putDataUrl(PNG);
    expect(await store.getDataUrl(ref)).toBe(PNG);
  });
});


describe("ręczne sprzątanie nieużywanych plików (Z-6.6)", () => {
  /** `n` różnych plików (inne bajty = inny klucz). */
  async function files(n: number): Promise<string[]> {
    const refs: string[] = [];
    for (let i = 0; i < n; i++) refs.push(await store.putBytes(new Uint8Array([i, i + 1, i + 2, 7]), "image/png"));
    return refs;
  }

  it("unusedFiles liczy tylko pliki bez odwołania i starsze niż karencja, z rozmiarem", async () => {
    const [used, orphan] = await files(2);
    expect(await store.unusedFiles(new Set([used]))).toEqual({ count: 0, bytes: 0 });
    expect(await store.unusedFiles(new Set([used]), Date.now() + GC_GRACE_MS + 1)).toEqual({ count: 1, bytes: 4 });
    expect(await store.has(orphan)).toBe(true);
  });

  it("bezpiecznik zostawia większość magazynu bez właściciela; `force` (zlecone przez użytkownika) ją usuwa, używane zostają", async () => {
    const refs = await files(30);
    const used = new Set(refs.slice(0, 5));
    const later = Date.now() + GC_GRACE_MS + 1;
    expect(await store.collectGarbage(used, later)).toBe(0);
    expect(await store.collectGarbage(used, later, GC_GRACE_MS, { force: true })).toBe(25);
    for (const r of refs.slice(0, 5)) expect(store.has(r)).toBe(true);
    expect(store.has(refs[29])).toBe(false);
  });
});
