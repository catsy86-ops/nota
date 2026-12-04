import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PushItem } from "@/lib/push/schedule";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", () => ({ toast }));
vi.mock("@/lib/yjsStore", () => ({ yjsStore: { ready: async () => {} } }));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: "granted" }),
    createChannel: async () => {},
    registerActionTypes: async () => {},
    addListener: async () => ({ remove: async () => {} }),
    getPending: async () => ({ notifications: [] }),
    getDeliveredNotifications: async () => ({ notifications: [] }),
    cancel: async () => {},
    schedule: async () => ({ notifications: [] }),
    checkExactNotificationSetting: async () => ({ exact_alarm: "granted" }),
  },
}));

const H = 3_600_000;
const T0 = new Date(2026, 9, 14, 12).getTime();
const item = (key: string, at: number, title: string): PushItem => ({ key, at, title, body: "", url: "/grafik" });
let visibility: DocumentVisibilityState = "visible";
const setVisible = (v: DocumentVisibilityState) => { visibility = v; document.dispatchEvent(new Event("visibilitychange")); };
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("nativeSink: brakujące powiadomienia (A7)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    localStorage.clear();
    toast.mockClear();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    visibility = "visible";
  });
  afterEach(() => { vi.useRealTimers(); vi.resetModules(); });

  it("alarm przy schowanej aplikacji → dymek po powrocie; alarm przy otwartej → bez dymka", async () => {
    const { nativeSink } = await import("./nativeSink");
    await nativeSink.available();
    await flush();
    await nativeSink.replace([item("a:1", T0 + H, "Zmiana za 60 min"), item("v:1", T0 + 3 * H, "Serwis dziś: Lipowa")]);
    // Pierwszy alarm przychodzi, gdy aplikacja jest na ekranie; planowanie potem zdejmuje go z planu.
    vi.setSystemTime(T0 + 2 * H);
    await nativeSink.replace([item("v:1", T0 + 3 * H, "Serwis dziś: Lipowa")]);
    setVisible("hidden");
    vi.setSystemTime(T0 + 4 * H);
    setVisible("visible");
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(toast.mock.calls[0][0]).toBe("Gdy aplikacja była zamknięta, przyszło 1 powiadomienie");
    expect(toast.mock.calls[0][1].description).toBe("Serwis dziś: Lipowa");
    // Drugi powrót — te same terminy nie wracają.
    setVisible("hidden");
    setVisible("visible");
    await flush();
    expect(toast).toHaveBeenCalledTimes(1);
  });
});
