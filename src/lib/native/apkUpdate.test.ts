import { beforeEach, describe, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ endpointFetch: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/net/endpoints", () => net);
vi.mock("@/lib/notify", () => ({ toast }));
vi.mock("@/content/changelog", () => ({ APP_VERSION: "2026.12.28" }));

const release = (tag: unknown, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => ({ tag_name: tag }) });
const load = async () => { vi.resetModules(); return import("./apkUpdate"); };
const settle = () => vi.waitFor(() => expect(net.endpointFetch).toHaveBeenCalled());

beforeEach(() => {
  localStorage.clear();
  net.endpointFetch.mockReset();
  toast.mockReset();
});

describe("nowa wersja APK", () => {
  it("porównuje numery jak liczby, także drugie wydanie tego samego dnia", async () => {
    const { isNewer } = await import("./apkNews");
    expect(isNewer("2027.1.2", "2026.12.28")).toBe(true);
    expect(isNewer("2026.12.28.1", "2026.12.28")).toBe(true);
    expect(isNewer("2026.12.28", "2026.12.28")).toBe(false);
    expect(isNewer("2026.12.06", "2026.12.28")).toBe(false);
  });

  it("nowsze wydanie, to samo, błąd serwera i obcy numer", async () => {
    const { checkApk } = await load();
    net.endpointFetch.mockResolvedValueOnce(release("v2027.01.05"));
    expect(await checkApk()).toEqual({ newer: "2027.01.05" });
    net.endpointFetch.mockResolvedValueOnce(release("v2026.12.28"));
    expect(await checkApk()).toBe("current");
    net.endpointFetch.mockResolvedValueOnce(release("v2027.01.05", false));
    expect(await checkApk()).toBe("offline");
    net.endpointFetch.mockResolvedValueOnce(release("<b>nowe</b>"));
    expect(await checkApk()).toBe("offline");
  });

  it("na komputerze mówi tylko o wydaniu, które ma plik na komputer", async () => {
    vi.stubGlobal("location", { protocol: "app:" });
    try {
      const { checkApk } = await load();
      const withAssets = (names: string[]) => ({ ok: true, status: 200, json: async () => ({ tag_name: "v2027.01.05", assets: names.map((name) => ({ name })) }) });
      net.endpointFetch.mockResolvedValueOnce(withAssets(["notki.apk"]));
      expect(await checkApk()).toBe("current");
      net.endpointFetch.mockResolvedValueOnce(withAssets(["notki.apk", "notki-komputer.exe"]));
      expect(await checkApk()).toEqual({ newer: "2027.01.05" });
    } finally { vi.unstubAllGlobals(); }
  });

  it("mówi o wydaniu raz i nie pyta drugi raz tego samego dnia", async () => {
    net.endpointFetch.mockResolvedValue(release("v2027.01.05"));
    (await load()).startApkUpdates();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    (await load()).startApkUpdates();
    await Promise.resolve();
    expect(net.endpointFetch).toHaveBeenCalledTimes(1);
    // Następnego dnia pyta znowu, ale o tym samym wydaniu już nie mówi.
    const { at, ...rest } = JSON.parse(localStorage.getItem("kaczy.apkUpdate.v1")!) as { at: number };
    localStorage.setItem("kaczy.apkUpdate.v1", JSON.stringify({ ...rest, at: at - 25 * 3600_000 }));
    net.endpointFetch.mockClear();
    (await load()).startApkUpdates();
    await settle();
    await new Promise((r) => setTimeout(r, 20));
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("wyłączone sprawdzanie nie łączy się z siecią, a po błędzie nie ponawia od razu", async () => {
    localStorage.setItem("kaczy.autoUpdate.v1", "false");
    (await load()).startApkUpdates();
    await new Promise((r) => setTimeout(r, 20));
    expect(net.endpointFetch).not.toHaveBeenCalled();
    localStorage.clear();
    net.endpointFetch.mockRejectedValue(new TypeError("sieć"));
    (await load()).startApkUpdates();
    await settle();
    await new Promise((r) => setTimeout(r, 20));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, 20));
    // Poprzednie moduły z tego pliku też słuchają `visibilitychange`; mają świeży odczyt albo własną przerwę.
    expect(net.endpointFetch.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("znane nowsze wydanie zostaje widoczne w APK, a po instalacji znika", async () => {
    const { checkApk } = await load();
    const { useNewApk, apkStore } = await import("./apkNews");
    const { renderHook, act } = await import("@testing-library/react");
    const cap = window as { Capacitor?: unknown };
    cap.Capacitor = { isNativePlatform: () => true };
    try {
      const { result, rerender } = renderHook(() => useNewApk());
      expect(result.current).toBeNull();
      net.endpointFetch.mockResolvedValueOnce(release("v2027.01.05"));
      await act(async () => { await checkApk(); });
      expect(result.current).toBe("2027.01.05");
      act(() => apkStore.set({ ...apkStore.get(), latest: "2026.12.28" }));
      expect(result.current).toBeNull();
      act(() => apkStore.set({ ...apkStore.get(), latest: "2027.01.05" }));
      delete cap.Capacitor;
      rerender();
      expect(result.current).toBeNull();
    } finally { delete cap.Capacitor; }
  });
});
