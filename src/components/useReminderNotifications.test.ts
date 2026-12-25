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

  it.each([[2, "2 przypomnienia czekają"], [5, "5 przypomnień czeka"]])("%i zaległych: jeden dymek z odmianą", async (n, title) => {
    const { useReminderNotifications } = await import("./useReminderNotifications");
    const due = Array.from({ length: n }, (_, i) => note({ id: `n${i}`, reminder: Date.now() - 60_000 }));
    renderHook(() => useReminderNotifications(due, vi.fn()));
    expect(toastMock.mock.calls.map((c) => c[0])).toEqual([title]);
  });

  it("dymek czekający na zamknięcie okna: usunięty albo przesunięty termin serii nie wraca", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 9, 1) });
    const mm = vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList);
    try {
      const { useReminderNotifications } = await import("./useReminderNotifications");
      const at = new Date(2026, 11, 24, 9, 0).getTime();
      const next = new Date(2026, 11, 25, 9, 0).getTime();
      for (const [reminder, shown] of [[null, 0], [at + 3 * 3_600_000, 0], [next, 1]] as const) {
        toastMock.custom.mockClear();
        document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
        const fired = vi.fn();
        const h = renderHook(({ list }) => useReminderNotifications(list, fired), { initialProps: { list: [note({ reminder: at, reminderRepeat: "daily" })] } });
        expect(fired.mock.calls[0].slice(0, 2)).toEqual(["n1", next]);
        h.rerender({ list: [note({ reminder, reminderRepeat: "daily" })] });
        document.body.innerHTML = "";
        vi.advanceTimersByTime(600);
        expect(toastMock.custom).toHaveBeenCalledTimes(shown);
        if (shown) {
          // Termin zmieniony już pod widocznym dymkiem: „Gotowe” go nie nadpisuje.
          fired.mockClear();
          const props = toastMock.custom.mock.calls[0][0]("t").props as { onDone: () => void };
          h.rerender({ list: [note({ reminder: null })] });
          props.onDone();
          expect(fired).not.toHaveBeenCalled();
        }
        h.unmount();
        vi.advanceTimersByTime(31_000);
      }
    } finally { mm.mockRestore(); vi.useRealTimers(); document.body.innerHTML = ""; }
  });

  it("termin jednorazowy, którego dymek nie zdążył się pokazać, odpali po ponownym otwarciu", async () => {
    vi.useFakeTimers();
    const mm = vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList);
    try {
      const { useReminderNotifications } = await import("./useReminderNotifications");
      document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
      renderHook(() => useReminderNotifications([note({ reminder: Date.now() - 60_000 })], vi.fn()));
      const saved = () => JSON.parse(localStorage.getItem("dash-notes-fired-reminders") ?? "[]") as string[];
      expect(toastMock.custom).not.toHaveBeenCalled();
      expect(saved()).toEqual([]);
      document.body.innerHTML = "";
      vi.advanceTimersByTime(600);
      expect(toastMock.custom).toHaveBeenCalledTimes(1);
      expect(saved()).toEqual(["n1"]);
    } finally { mm.mockRestore(); vi.useRealTimers(); document.body.innerHTML = ""; }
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
