import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DZIEN } from "@/lib/storage/names";

const env = vi.hoisted(() => ({ native: false, upload: vi.fn(async () => {}) }));
vi.mock("@/lib/native/platform", () => ({ isNativeShell: () => env.native }));
vi.mock("@/lib/push/client", () => ({ uploadSchedule: env.upload }));
vi.mock("./nativeSink", () => ({ nativeSink: { id: "native" } }));

const load = async () => ({ ...(await import("./sink")), ...(await import("./activeSink")), ...(await import("@/lib/push/prefs")) });
beforeEach(() => { localStorage.clear(); vi.resetModules(); env.native = false; env.upload.mockClear(); });
afterEach(() => localStorage.clear());

describe("activeSink", () => {
  it("PWA: push dopiero po włączeniu; alarmy telefonu się nie liczą", async () => {
    const m = await load();
    m.nativeAlarmPrefs.set({ enabled: true });
    expect(await m.activeSink()).toBeNull();
    m.updatePushPrefs({ enabled: true });
    expect((await m.activeSink())?.id).toBe("webpush");
  });

  it("APK: alarmy systemowe; włączony push się nie liczy", async () => {
    env.native = true;
    const m = await load();
    m.updatePushPrefs({ enabled: true });
    expect(await m.activeSink()).toBeNull();
    m.nativeAlarmPrefs.set({ enabled: true });
    expect((await m.activeSink())?.id).toBe("native");
  });

  it("push dostaje kopię listy i znacznik wysyłki przy chowaniu aplikacji", async () => {
    const m = await load();
    m.updatePushPrefs({ enabled: true });
    const items = [{ key: "a:1", at: 1, title: "A", body: "", url: "/" }];
    const sink = await m.activeSink();
    await sink!.replace(items, true);
    expect(env.upload).toHaveBeenCalledWith(items, true);
    expect((env.upload.mock.calls[0] as unknown[])[0]).not.toBe(items);
  });

  it("zły zapis ustawień alarmów nie włącza ich", async () => {
    localStorage.setItem(DZIEN.alarms, JSON.stringify({ enabled: "tak", urgent: 1 }));
    const m = await load();
    expect(m.nativeAlarmPrefs.get()).toMatchObject({ enabled: false });
    expect(m.nativeAlarmPrefs.get().urgent).toBeUndefined();
  });
});
