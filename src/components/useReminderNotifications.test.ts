import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { Note } from "@/lib/types/note";

const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { custom: vi.fn(), dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
);
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/undoToast", () => ({ toastWithUndo: vi.fn() }));
vi.mock("@/lib/systemNotification", () => ({ showSystemNotification: vi.fn() }));
vi.mock("@/lib/reminderDoneHooks", () => ({ afterReminderDone: vi.fn(async () => undefined) }));

const note = (over: Partial<Note>): Note => ({ id: "n1", title: "Alarm", content: "", reminder: null, ...over }) as Note;

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

// Fala 1 (emulator APK, 2026-12-12): „Gotowe” z alarmu przy zamkniętej aplikacji zostawiało dymek terminu w aplikacji.
describe("useReminderNotifications — akcja z powiadomienia na zimnym starcie", () => {
  it("zaległe przypomnienie bez akcji pokazuje dymek ze stałym id notatki", async () => {
    const { useReminderNotifications } = await import("./useReminderNotifications");
    renderHook(() => useReminderNotifications([note({ reminder: Date.now() - 60_000 })], vi.fn()));
    expect(toastMock.custom).toHaveBeenCalledTimes(1);
    expect(toastMock.custom.mock.calls[0][1]).toMatchObject({ id: "reminder-due-n1" });
  });

  it("„Gotowe” z adresu (?akcja=done) odhacza termin i nie pokazuje dymku z nieaktualnej listy notatek", async () => {
    window.history.replaceState(null, "", "/notatka/n1?akcja=done");
    const { useReminderNotifications } = await import("./useReminderNotifications");
    const fired = vi.fn();
    renderHook(() => useReminderNotifications([note({ reminder: Date.now() - 60_000 })], fired));
    expect(fired).toHaveBeenCalledWith("n1", null);
    expect(toastMock.custom).not.toHaveBeenCalled();
    expect(toastMock.dismiss).toHaveBeenCalledWith("reminder-due-n1");
    expect(window.location.search).toBe("");
  });
});
