import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pushPrefs } from "@/lib/push/prefs";
import { nativeAlarmPrefs } from "@/lib/reminders/sink";
import { notificationReach } from "./notificationReach";

const env = vi.hoisted(() => ({ native: false, support: "ok", permission: "granted" }));
vi.mock("@/lib/native/platform", () => ({ isNativeShell: () => env.native }));
vi.mock("@/lib/push/client", () => ({ pushSupport: () => env.support }));
vi.mock("@/lib/notificationPermission", () => ({ getNotificationPermission: () => env.permission }));

const push = (enabled: boolean) => pushPrefs.set({ ...pushPrefs.get(), server: "https://push.example.com", enabled });
const reset = () => { Object.assign(env, { native: false, support: "ok", permission: "granted" }); push(false); nativeAlarmPrefs.set({ enabled: false }); };
beforeEach(reset);
afterEach(reset);

describe("kiedy przyjdzie powiadomienie (4.3)", () => {
  it("sama strona: tylko przy otwartej aplikacji, także przed pytaniem o zgodę", () => {
    expect(notificationReach()).toBe("open");
    env.permission = "default";
    expect(notificationReach()).toBe("open");
  });
  it("push działa zawsze, dopóki przeglądarka ma zgodę", () => {
    push(true);
    expect(notificationReach()).toBe("always");
    env.permission = "denied";
    expect(notificationReach()).toBe("blocked");
  });
  it("iPhone w Safari i aplikacja Android", () => {
    env.support = "ios-browser"; env.permission = "unsupported";
    expect(notificationReach()).toBe("ios");
    env.native = true;
    expect(notificationReach()).toBe("apk-off");
    nativeAlarmPrefs.set({ enabled: true });
    expect(notificationReach()).toBe("always");
  });
});
