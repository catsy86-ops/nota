import { beforeEach, describe, expect, it, vi } from "vitest";

const fs = vi.hoisted(() => ({
  writeFile: vi.fn(async ({ path }: { path: string; data: string }) => ({ uri: `file:///cache/${path}` })),
  appendFile: vi.fn(async (_: { path: string; data: string }) => undefined),
  rmdir: vi.fn(async () => undefined),
  readdir: vi.fn(async () => ({ files: [{ name: "JPEG_1.jpg" }] })),
  deleteFile: vi.fn(async () => undefined),
}));
const share = vi.hoisted(() => ({ share: vi.fn(async () => ({})) }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/filesystem", () => ({ Filesystem: fs, Directory: { Cache: "CACHE", External: "EXTERNAL" } }));
const documents = vi.hoisted(() => ({ print: vi.fn(async (_: { name: string }) => undefined), open: vi.fn(async (_: { uri: string; type: string }) => undefined) }));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => documents }));
vi.mock("@capacitor/share", () => ({ Share: share }));
vi.mock("@/lib/notify", () => ({ toast: { error: toastError } }));

import { blobToBase64, installNativeFiles, installShareShim, openBlob, safeFileName, saveBlob, SHARE_CLEANUP_MS, WRITE_CHUNK_BYTES } from "./fileShare";

beforeEach(() => {
  fs.writeFile.mockClear();
  fs.appendFile.mockReset().mockResolvedValue(undefined);
  fs.rmdir.mockClear();
  share.share.mockReset().mockResolvedValue({});
  toastError.mockClear();
});

describe("drukowanie, otwieranie i zdjęcia z aparatu (APK)", () => {
  it("window.print woła systemowe drukowanie, a po zamknięciu okna przychodzi afterprint", async () => {
    installNativeFiles();
    const after = vi.fn();
    window.addEventListener("afterprint", after, { once: true });
    window.print();
    expect(documents.print).toHaveBeenCalled();
    await vi.waitFor(() => expect(after).toHaveBeenCalled());
  });

  it("PDF otwiera się w innej aplikacji, a gdy się nie da — arkusz udostępniania", async () => {
    const pdf = new Blob(["%PDF"], { type: "application/pdf" });
    await openBlob(pdf, "rzut.pdf");
    expect(documents.open).toHaveBeenCalledWith({ uri: expect.stringMatching(/out\/.+\/rzut\.pdf$/), type: "application/pdf" });
    expect(share.share).not.toHaveBeenCalled();
    documents.open.mockRejectedValueOnce(new Error("brak aplikacji"));
    await openBlob(pdf, "rzut.pdf");
    expect(share.share).toHaveBeenCalled();
  });

  it("zdjęcie z aparatu znika z katalogu telefonu po chwili, zwykły wybór pliku niczego nie kasuje", async () => {
    vi.useFakeTimers();
    try {
      installNativeFiles();
      fs.deleteFile.mockClear();
      const input = document.createElement("input");
      input.type = "file";
      document.body.append(input);
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(SHARE_CLEANUP_MS + 1);
      expect(fs.deleteFile).not.toHaveBeenCalled();
      input.setAttribute("capture", "environment");
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(SHARE_CLEANUP_MS - 1000);
      expect(fs.deleteFile).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect(fs.deleteFile).toHaveBeenCalledWith({ path: "Pictures/JPEG_1.jpg", directory: "EXTERNAL" });
      input.remove();
    } finally { vi.useRealTimers(); }
  });
});

describe("fileShare (Z-13.4)", () => {
  it("nazwa pliku bez ukośników, znaków sterujących i kropek na początku", () => {
    expect(safeFileName("../../etc/passwd")).toBe("_.._etc_passwd");
    expect(safeFileName("raport\u0000:2026.pdf")).toBe("raport_2026.pdf");
    expect(safeFileName("...")).toBe("plik");
    expect(safeFileName("Kopia NOTKI.json")).toBe("Kopia NOTKI.json");
  });

  it("base64 dużego pliku (po kawałkach, bez przepełnienia stosu)", async () => {
    const bytes = Uint8Array.from({ length: 200_000 }, (_, i) => i & 0xff);
    const b64 = await blobToBase64(new Blob([bytes]));
    expect(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))).toEqual(bytes);
  });

  it("navigator.share z plikami: zapis do pamięci podręcznej i arkusz z adresami plików", async () => {
    const nav = {} as Navigator;
    installShareShim(nav);
    expect(fs.rmdir).toHaveBeenCalledWith(expect.objectContaining({ path: "out", directory: "CACHE", recursive: true }));
    expect(nav.canShare({ files: [] })).toBe(false);
    expect(nav.canShare({ files: [new File(["a"], "a.pdf")] })).toBe(true);
    await nav.share({ title: "Raport", text: "tekst", files: [new File(["a"], "a.pdf"), new File(["b"], "a.pdf")] });
    const paths = fs.writeFile.mock.calls.map((c) => (c[0] as unknown as { path: string }).path);
    expect(new Set(paths).size).toBe(2);
    expect(fs.writeFile.mock.calls.every((c) => (c[0] as unknown as { directory: string }).directory === "CACHE")).toBe(true);
    expect(share.share).toHaveBeenCalledWith(expect.objectContaining({ title: "Raport", text: "tekst", files: paths.map((p) => `file:///cache/${p}`) }));
  });

  it("porcja zapisu jest wielokrotnością 3 (base64 bez dopełnienia w środku pliku)", () => {
    expect(WRITE_CHUNK_BYTES % 3).toBe(0);
  });

  it("duży plik zapisywany porcjami: writeFile, potem appendFile; bajty składają się w całość (1.14)", async () => {
    const bytes = new Uint8Array(2 * WRITE_CHUNK_BYTES + 5);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7) & 0xff;
    const nav = {} as Navigator;
    installShareShim(nav);
    await nav.share({ files: [new File([bytes], "kopia.json")] });
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
    expect(fs.appendFile).toHaveBeenCalledTimes(2);
    const path = fs.writeFile.mock.calls[0][0].path;
    expect(fs.appendFile.mock.calls.every((c) => c[0].path === path)).toBe(true);
    const parts = [fs.writeFile.mock.calls[0][0].data, ...fs.appendFile.mock.calls.map((c) => c[0].data)];
    // Każda porcja to osobny, pełny base64 — bez dopełnienia `=` poza ostatnią.
    expect(parts.slice(0, -1).every((p) => !p.includes("="))).toBe(true);
    const joined = Buffer.concat(parts.map((p) => Buffer.from(p, "base64")));
    expect(joined.length).toBe(bytes.length);
    expect(joined.equals(Buffer.from(bytes))).toBe(true);
  });

  it("mały plik — jedno writeFile, bez appendFile; pusty plik też powstaje", async () => {
    const nav = {} as Navigator;
    installShareShim(nav);
    await nav.share({ files: [new File(["abc"], "a.txt"), new File([], "pusty.txt")] });
    expect(fs.writeFile).toHaveBeenCalledTimes(2);
    expect(fs.appendFile).not.toHaveBeenCalled();
  });

  it("błąd dopisywania porcji kończy udostępnianie błędem, arkusz się nie otwiera", async () => {
    fs.appendFile.mockRejectedValueOnce(new Error("No space left on device"));
    const nav = {} as Navigator;
    installShareShim(nav);
    await expect(nav.share({ files: [new File([new Uint8Array(WRITE_CHUNK_BYTES + 1)], "k.json")] })).rejects.toThrow(/No space/);
    expect(share.share).not.toHaveBeenCalled();
  });

  it("anulowanie arkusza to AbortError, jak w przeglądarce", async () => {
    const nav = {} as Navigator;
    installShareShim(nav);
    share.share.mockRejectedValue(new Error("Share canceled"));
    await expect(nav.share({ text: "x" })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("saveBlob: anulowanie po cichu, inny błąd — komunikat zamiast wyjątku", async () => {
    share.share.mockRejectedValueOnce(new Error("Share canceled"));
    expect(await saveBlob(new Blob(["x"]), "a.txt")).toBe("unsure");
    expect(toastError).not.toHaveBeenCalled();
    share.share.mockRejectedValueOnce(new Error("No space"));
    expect(await saveBlob(new Blob(["x"]), "a.txt")).toBe("failed");
    expect(toastError).toHaveBeenCalledTimes(1);
    share.share.mockResolvedValueOnce({});
    expect(await saveBlob(new Blob(["x"]), "a.txt")).toBe("saved");
  });
});

describe("bezpieczeństwo udostępniania", () => {
  it("url tylko http(s); file:// i content:// odrzucone", async () => {
    const nav = {} as Navigator;
    installShareShim(nav);
    await nav.share({ text: "a", url: "file:///data/data/x/db" });
    await nav.share({ text: "b", url: "content://evil/x" });
    await nav.share({ text: "c", url: "https://example.pl/a" });
    const urls = (share.share.mock.calls as unknown as [{ url?: string }][]).map((c) => c[0].url);
    expect(urls).toEqual([undefined, undefined, "https://example.pl/a"]);
  });

  it("pliki udostępnienia są kasowane po zamknięciu arkusza (z opóźnieniem), także po anulowaniu", async () => {
    // Sztuczne zegary blokują `FileReader` z jsdom — przechwytujemy samo zaplanowanie sprzątania.
    const planned: (() => void)[] = [];
    const realSetTimeout = globalThis.setTimeout;
    const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === SHARE_CLEANUP_MS) { planned.push(fn); return 0; }
      return realSetTimeout(fn, ms);
    }) as typeof setTimeout);
    try {
      const nav = {} as Navigator;
      installShareShim(nav);
      fs.rmdir.mockClear();
      share.share.mockRejectedValueOnce(new Error("Share canceled"));
      await expect(nav.share({ files: [new File(["k"], "kopia.json")] })).rejects.toMatchObject({ name: "AbortError" });
      expect(fs.rmdir).not.toHaveBeenCalled();
      expect(planned).toHaveLength(1);
      planned[0]();
      const calls = fs.writeFile.mock.calls as unknown as [{ path: string }][];
      const dir = calls[calls.length - 1][0].path.split("/").slice(0, 2).join("/");
      expect(fs.rmdir).toHaveBeenCalledWith(expect.objectContaining({ path: dir, directory: "CACHE", recursive: true }));
    } finally {
      spy.mockRestore();
    }
  });
});

describe("downloadBlob w powłoce", () => {
  it("idzie przez arkusz udostępniania, nie przez link", async () => {
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
    try {
      const { downloadBlob } = await import("@/lib/downloadBlob");
      downloadBlob(new Blob(["x"]), "plik.txt");
      await vi.waitFor(() => expect(share.share).toHaveBeenCalled());
      expect(click).not.toHaveBeenCalled();
    } finally {
      delete (window as { Capacitor?: unknown }).Capacitor;
      click.mockRestore();
    }
  });
});
