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

import { startOpenFiles } from "./openFile";

let wake: () => void = () => undefined;
beforeEach(() => {
  vi.clearAllMocks();
  plugin.addListener.mockImplementation(async (_e: string, l: () => void) => { wake = l; return { remove: async () => undefined }; });
  // `Blob` z jsdom, nie z `Response`: na Node 22 (CI) `File` z jsdom zamienia obcy `Blob` na tekst „[object Blob]”.
  net.sameOriginFetch.mockImplementation(async () => ({ ok: true, status: 200, blob: async () => new Blob(["%PDF-1.7"]) }));
});

describe("plik z innej aplikacji (APK)", () => {
  it("oddaje czekający plik, a potem następny po zdarzeniu, i usuwa kopie", async () => {
    plugin.take.mockResolvedValueOnce({ path: "/cache/in/a", name: "rzut.pdf" }).mockResolvedValueOnce({ path: "/cache/in/b", name: "" });
    const got: File[] = [];
    await startOpenFiles((f) => got.push(f));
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
    await startOpenFiles(onFile);
    await vi.waitFor(() => expect(plugin.take).toHaveBeenCalled());
    expect(onFile).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("za duży i nieczytelny plik dają komunikat, a kopia i tak znika", async () => {
    plugin.take.mockResolvedValueOnce({ error: "size" }).mockResolvedValueOnce({ path: "/cache/in/c", name: "x.dxf" });
    net.sameOriginFetch.mockResolvedValue(new Response("", { status: 404 }));
    const onFile = vi.fn();
    await startOpenFiles(onFile);
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith("Plik jest za duży", expect.anything()));
    wake();
    await vi.waitFor(() => expect(plugin.done).toHaveBeenCalledWith({ path: "/cache/in/c" }));
    expect(onFile).not.toHaveBeenCalled();
  });
});
