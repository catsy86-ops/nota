import { describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({ listener: null as null | ((e: unknown) => void), types: [] as unknown[] }));
vi.mock("@/lib/notify", () => ({ toast: vi.fn() }));
vi.mock("@/lib/yjsStore", () => ({ yjsStore: { ready: async () => {} } }));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: "granted" }),
    createChannel: async () => {},
    registerActionTypes: async (o: { types: unknown[] }) => { plugin.types = o.types; },
    addListener: async (_: string, fn: (e: unknown) => void) => { plugin.listener = fn; return { remove: async () => {} }; },
    getPending: async () => ({ notifications: [] }),
    getDeliveredNotifications: async () => ({ notifications: [] }),
    cancel: async () => {},
    schedule: async () => ({ notifications: [] }),
    checkExactNotificationSetting: async () => ({ exact_alarm: "granted" }),
  },
}));

describe("nativeSink: odpowiedź z pola powiadomienia (A5)", () => {
  it("przyciski z polem są zarejestrowane, a wpisany tekst idzie do strony zdarzeniem", async () => {
    const { nativeSink } = await import("./nativeSink");
    await nativeSink.available();
    await nativeSink.replace([]);
    const types = plugin.types as { id: string; actions: { id: string; input?: boolean }[] }[];
    expect(types.find((t) => t.id === "note-snooze")?.actions.find((a) => a.id === "snooze-at")?.input).toBe(true);
    expect(types.find((t) => t.id === "capture")?.actions).toEqual([{ id: "inbox", title: "Dopisz do Skrzynki", input: true }]);

    const got: unknown[] = [];
    const { onNotificationInput } = await import("@/lib/notificationInput");
    onNotificationInput("inbox", (d) => got.push(d));
    onNotificationInput("snooze-at", (d) => got.push(d));
    plugin.listener!({ actionId: "inbox", inputValue: "  Kupić kolanka 16  ", notification: { id: 5, title: "Dziś: zmiana", extra: { url: "/dzis" } } });
    plugin.listener!({ actionId: "snooze-at", inputValue: "piątek 8:00", notification: { id: 6, title: "Leki", extra: { url: "/notatka/n1", noteId: "n1" } } });
    plugin.listener!({ actionId: "inbox", inputValue: "", notification: { id: 7, title: "x", extra: {} } });
    await vi.waitFor(() => expect(got).toHaveLength(2));
    expect(got).toEqual([{ kind: "inbox", text: "Kupić kolanka 16" }, { kind: "snooze-at", text: "piątek 8:00", noteId: "n1" }]);
  });
});
