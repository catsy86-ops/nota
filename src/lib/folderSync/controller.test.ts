import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ saved: undefined as unknown, sync: vi.fn(), loaded: true, del: vi.fn(async () => {}) }));
vi.mock("idb-keyval", () => ({ get: async () => env.saved, set: async (_k: string, v: unknown) => { env.saved = v; }, del: env.del }));
vi.mock("@/lib/yjsStore", () => ({ yjsStore: { ready: async () => {}, loadedFromDisk: () => env.loaded, isPersistenceOrigin: () => false, doc: { on: () => {}, off: () => {} } } }));
vi.mock("./yjsPort", () => ({ yjsFolderSyncStore: {} }));
vi.mock("./dirFs", () => ({ handleFs: () => ({}) }));
vi.mock("./run", () => ({ syncFolder: env.sync }));

const REPORT = { written: 1 };
type Perm = "granted" | "prompt" | "denied";
const folder = (state: Perm, answer: Perm = "granted") => {
  const h = { name: "Notatki", state, queryPermission: async () => h.state, requestPermission: vi.fn(async () => (h.state = answer)) };
  return h;
};
const load = async () => {
  const m = await import("./controller");
  return { ...m, view: renderHook(() => m.useFolderSyncState()).result };
};

beforeEach(() => { vi.resetModules(); env.saved = undefined; env.loaded = true; env.sync.mockReset().mockResolvedValue(REPORT); env.del.mockClear(); });
afterEach(() => { delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker; });
const picker = (h: unknown) => { (window as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn(async () => { if (h instanceof Error) throw h; return h; }); };

describe("sterownik folderu na dysku", () => {
  it("przeglądarka bez File System Access: niedostępne, wybór nic nie robi", async () => {
    const m = await load();
    expect(m.view.current.phase).toBe("unsupported");
    expect(await m.pickFolder()).toBe(false);
  });

  it("dane nie wczytały się z dysku: pusty dokument nie rusza plików w folderze", async () => {
    env.loaded = false;
    picker(folder("granted"));
    const m = await load();
    await act(async () => { await m.pickFolder(); });
    expect(env.sync).not.toHaveBeenCalled();
    expect(m.view.current.phase).toBe("error");
  });

  it("wybór folderu od razu synchronizuje; rozłączenie zapomina uchwyt", async () => {
    picker(folder("granted"));
    const m = await load();
    await act(async () => { expect(await m.pickFolder()).toBe(true); });
    expect(m.view.current).toMatchObject({ phase: "idle", folderName: "Notatki", last: REPORT, error: null });
    await act(() => m.disconnectFolder());
    expect(env.del).toHaveBeenCalledTimes(1);
    expect(m.view.current).toMatchObject({ phase: "off", folderName: null });
    await act(() => m.syncNow());
    expect(env.sync).toHaveBeenCalledTimes(1);
  });

  it("anulowany wybór i odmowa zgody nie podłączają folderu", async () => {
    picker(new Error("AbortError"));
    let m = await load();
    expect(await m.pickFolder()).toBe(false);
    vi.resetModules();
    picker(folder("prompt", "denied"));
    m = await load();
    expect(await m.pickFolder()).toBe(false);
    expect(env.saved).toBeUndefined();
    expect(env.sync).not.toHaveBeenCalled();
  });

  it("po restarcie bez zgody czeka na „Zezwól” i sam nie pyta", async () => {
    const h = folder("prompt");
    env.saved = h;
    picker(h);
    const m = await load();
    let stop = () => {};
    await act(async () => { stop = m.startFolderSync(); await vi.waitFor(() => expect(m.view.current.phase).toBe("needs-permission")); });
    expect(h.requestPermission).not.toHaveBeenCalled();
    expect(env.sync).not.toHaveBeenCalled();
    await act(async () => { expect(await m.grantPermission()).toBe(true); });
    expect(m.view.current.phase).toBe("idle");
    expect(env.sync).toHaveBeenCalledTimes(1);
    stop();
  });

  it("zmiana w trakcie przebiegu zamawia jeden następny, nie równoległy", async () => {
    picker(folder("granted"));
    const m = await load();
    await act(async () => { await m.pickFolder(); });
    env.sync.mockClear();
    let finish = () => {};
    env.sync.mockImplementationOnce(() => new Promise((r) => { finish = () => r(REPORT); }));
    await act(async () => {
      const first = m.syncNow();
      void m.syncNow();
      void m.syncNow();
      await vi.waitFor(() => expect(env.sync).toHaveBeenCalledTimes(1));
      finish();
      await first;
      await vi.waitFor(() => expect(env.sync).toHaveBeenCalledTimes(2));
    });
    expect(env.sync).toHaveBeenCalledTimes(2);
  });

  it("błąd przebiegu widać w stanie, a następny przebieg go zdejmuje", async () => {
    picker(folder("granted"));
    const m = await load();
    env.sync.mockRejectedValueOnce(new Error("dysk odłączony"));
    await act(async () => { await m.pickFolder(); });
    expect(m.view.current).toMatchObject({ phase: "error", error: "dysk odłączony" });
    await act(() => m.syncNow());
    expect(m.view.current).toMatchObject({ phase: "idle", error: null });
  });
});
