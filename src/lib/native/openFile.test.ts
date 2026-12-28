import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  take: vi.fn(),
  done: vi.fn(async (_: { path: string }) => undefined),
  addListener: vi.fn(),
}));
const net = vi.hoisted(() => ({ sameOriginFetch: vi.fn() }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/core", () => ({ registerPlugin: () => plugin, Capacitor: { convertFileSrc: (p: string) => `/_capacitor_file_${p}` } }));
vi.mock("@/lib/net/endpoints", () => net);
vi.mock("@/lib/notify", () => ({ toast: { error: toastError } }));

import { SHORTCUTS, startOpenFiles } from "./openFile";

const drawing = (id: string, name: string) => ({ files: [{ path: `/cache/in/${id}`, name, type: "" }], skipped: 0 });
const none = { onDrawing: () => undefined, onShared: () => undefined, onShortcut: () => undefined };

let wake: () => void = () => undefined;
beforeEach(() => {
  vi.clearAllMocks();
  plugin.addListener.mockImplementation(async (_e: string, l: () => void) => { wake = l; return { remove: async () => undefined }; });
  // `Blob` z jsdom, nie z `Response`: na Node 22 (CI) `File` z jsdom zamienia obcy `Blob` na tekst „[object Blob]”.
  net.sameOriginFetch.mockImplementation(async () => ({ ok: true, status: 200, blob: async () => new Blob(["%PDF-1.7"]) }));
});

describe("plik z innej aplikacji (APK)", () => {
  it("oddaje czekający plik, a potem następny po zdarzeniu, i usuwa kopie", async () => {
    plugin.take.mockResolvedValueOnce(drawing("a", "rzut.pdf")).mockResolvedValueOnce(drawing("b", ""));
    const got: File[] = [];
    await startOpenFiles({ ...none, onDrawing: (f) => got.push(f) });
    await vi.waitFor(() => expect(got).toHaveLength(1));
    expect(got[0].name).toBe("rzut.pdf");
    expect(got[0].size).toBe(8);
    expect(net.sameOriginFetch).toHaveBeenCalledWith("/_capacitor_file_/cache/in/a");
    wake();
    await vi.waitFor(() => expect(got).toHaveLength(2));
    expect(got[1].name).toBe("Plan");
    await vi.waitFor(() => expect(plugin.done.mock.calls.map((c) => c[0].path)).toEqual(["/cache/in/a", "/cache/in/b"]));
  });

  it("nic nie czeka: bez komunikatu", async () => {
    plugin.take.mockResolvedValue({});
    const onFile = vi.fn();
    await startOpenFiles({ ...none, onDrawing: onFile });
    await vi.waitFor(() => expect(plugin.take).toHaveBeenCalled());
    expect(onFile).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("za duży i nieczytelny plik dają komunikat, a kopia i tak znika", async () => {
    plugin.take.mockResolvedValueOnce({ error: "size" }).mockResolvedValueOnce(drawing("c", "x.dxf"));
    net.sameOriginFetch.mockResolvedValue(new Response("", { status: 404 }));
    const onFile = vi.fn();
    await startOpenFiles({ ...none, onDrawing: onFile });
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith("Plik jest za duży", expect.anything()));
    wake();
    await vi.waitFor(() => expect(plugin.done).toHaveBeenCalledWith({ path: "/cache/in/c" }));
    expect(onFile).not.toHaveBeenCalled();
  });

  it("udostępnione zdjęcia i tekst idą do notatki, nieczytelne zdjęcie liczy się jako pominięte", async () => {
    plugin.take.mockResolvedValueOnce({
      shared: true, title: "Szacht", text: "3. piętro", skipped: 1,
      files: [{ path: "/cache/in/a", name: "a.jpg", type: "image/jpeg" }, { path: "/cache/in/b", name: "b.jpg", type: "image/jpeg" }],
    });
    net.sameOriginFetch.mockImplementationOnce(async () => ({ ok: true, status: 200, blob: async () => new Blob(["x"]) })).mockImplementationOnce(async () => ({ ok: false, status: 404 }));
    const onShared = vi.fn();
    const onDrawing = vi.fn();
    await startOpenFiles({ ...none, onShared, onDrawing });
    await vi.waitFor(() => expect(onShared).toHaveBeenCalled());
    const got = onShared.mock.calls[0][0];
    expect(got.files.map((f: File) => [f.name, f.type])).toEqual([["a.jpg", "image/jpeg"]]);
    expect(got.skipped).toBe(2);
    expect(new URLSearchParams(got.query).get("text")).toBe("3. piętro");
    expect(onDrawing).not.toHaveBeenCalled();
    expect(plugin.done).toHaveBeenCalledTimes(2);
  });

  it("skrót z ikony otwiera adres z listy, a obca nazwa nic nie robi", async () => {
    const onShortcut = vi.fn();
    plugin.take.mockResolvedValueOnce({ shortcut: "voice" }).mockResolvedValueOnce({ shortcut: "https://zla.example" }).mockResolvedValueOnce({ shortcut: "note" });
    await startOpenFiles({ ...none, onShortcut });
    await vi.waitFor(() => expect(onShortcut).toHaveBeenCalledWith("/praca?wpis=1&glos=1"));
    wake();
    await vi.waitFor(() => expect(plugin.take).toHaveBeenCalledTimes(2));
    wake();
    await vi.waitFor(() => expect(onShortcut).toHaveBeenLastCalledWith(null));
    expect(onShortcut).toHaveBeenCalledTimes(2);
  });

  it("lista skrótów zgadza się z plikiem Androida", async () => {
    const { readFileSync } = await import("node:fs");
    const xml = readFileSync("android/app/src/main/res/xml/shortcuts.xml", "utf8");
    expect([...xml.matchAll(/android:value="([^"]+)"/g)].map((m) => m[1])).toEqual([...SHORTCUTS.keys()]);
  });
});
