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
  // `toastWhenFree` trzyma czekające dymki i zegar w module — bez tego zegar z testu bez atrap czasu zostaje dla następnego.
  vi.resetModules();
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

  // U1.1: pusta lista sprzed wczytania notatek kasowała rejestr „już pokazane”, więc dymek wracał przy każdym otwarciu.
  it("pokazany termin nie wraca po ponownym otwarciu, choć lista jest najpierw pusta", async () => {
    const { useReminderNotifications } = await import("./useReminderNotifications");
    localStorage.setItem("dash-notes-fired-reminders", '["n1"]');
    const due = [note({ reminder: Date.now() - 60_000 })];
    const h = renderHook(({ list, ready }) => useReminderNotifications(list, vi.fn(), undefined, undefined, undefined, undefined, ready), { initialProps: { list: [] as Note[], ready: false } });
    h.rerender({ list: due, ready: true });
    expect(toastMock.custom).not.toHaveBeenCalled();
    expect(localStorage.getItem("dash-notes-fired-reminders")).toBe('["n1"]');
  });

  it("telefon: zbiorczy dymek pokazany od razu też zapisuje się jako pokazany", async () => {
    vi.useFakeTimers();
    const mm = vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList);
    try {
      const { useReminderNotifications } = await import("./useReminderNotifications");
      const list = ["a", "b"].map((id) => note({ id, title: id, reminder: Date.now() - 60_000 }));
      const h = renderHook(() => useReminderNotifications(list, vi.fn()));
      expect(toastMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(localStorage.getItem("dash-notes-fired-reminders")!)).toEqual(["a", "b"]);
      h.unmount();
      vi.advanceTimersByTime(31_000);
    } finally { mm.mockRestore(); vi.useRealTimers(); }
  });

  it("telefon: zbiorczy dymek czeka na zamknięcie okna i pomija terminy załatwione w międzyczasie", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 9, 1) });
    const mm = vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList);
    try {
      const { useReminderNotifications } = await import("./useReminderNotifications");
      document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
      const at = Date.now() - 60_000;
      const list = ["a", "b", "c"].map((id) => note({ id, title: id, reminder: at }));
      const h = renderHook(({ l }) => useReminderNotifications(l, vi.fn()), { initialProps: { l: list } });
      expect(toastMock).not.toHaveBeenCalled();
      // Druga partia w trakcie czekania dołącza do pierwszej, zamiast ją zastąpić.
      const later = [{ ...list[0], reminder: null }, list[1], list[2], note({ id: "d", title: "d", reminder: at }), note({ id: "e", title: "e", reminder: at })];
      h.rerender({ l: later });
      document.body.innerHTML = "";
      vi.advanceTimersByTime(300);
      expect(toastMock.mock.calls.map((c) => [c[0], c[1].description])).toEqual([["4 przypomnienia czekają", "b · c · d i 1 więcej"]]);
      // Pokazane, więc zapisane — przy następnym otwarciu nie wrócą.
      expect(JSON.parse(localStorage.getItem("dash-notes-fired-reminders")!)).toEqual(expect.arrayContaining(["b", "c", "d", "e"]));
      h.unmount();
      vi.advanceTimersByTime(31_000);
    } finally { mm.mockRestore(); vi.useRealTimers(); document.body.innerHTML = ""; }
  });

  it("komputer: dymek też czeka na zamknięcie okna (U4.2)", async () => {
    vi.useFakeTimers();
    try {
      const { useReminderNotifications } = await import("./useReminderNotifications");
      document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
      const h = renderHook(() => useReminderNotifications([note({ reminder: Date.now() - 60_000 })], vi.fn()));
      vi.advanceTimersByTime(5_000);
      expect(toastMock.custom).not.toHaveBeenCalled();
      document.body.innerHTML = "";
      vi.advanceTimersByTime(300);
      expect(toastMock.custom).toHaveBeenCalledTimes(1);
      h.unmount();
    } finally { vi.useRealTimers(); document.body.innerHTML = ""; }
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
    const mark = new Response(JSON.stringify({ key: "done:n1", at: Date.now() }));
    vi.stubGlobal("caches", { open: async () => ({ match: async () => mark, delete: async () => true }) });
    window.history.replaceState(null, "", "/notatka/n1?akcja=done");
    const { useReminderNotifications } = await import("./useReminderNotifications");
    const fired = vi.fn();
    renderHook(() => useReminderNotifications([note({ reminder: Date.now() - 60_000 })], fired));
    await vi.waitFor(() => expect(fired).toHaveBeenCalledWith("n1", null));
    vi.unstubAllGlobals();
    expect(toastMock.custom).not.toHaveBeenCalled();
    expect(toastMock.dismiss).toHaveBeenCalledWith("reminder-due-n1");
    expect(window.location.search).toBe("");
  });
  it("przycisk powiadomienia serii, która stoi już na następnym terminie, go nie gubi", async () => {
    const { seriesMovedOn } = await import("./useReminderNotifications");
    const day = 86_400_000;
    const rang = Date.now() - 300_000;
    const daily = note({ reminder: rang + day, reminderRepeat: "daily" });
    expect(seriesMovedOn(daily, rang)).toBe(true);
    // Odłożone ręcznie to samo wystąpienie, jednorazowy termin i stara wiadomość bez klucza idą dawną drogą.
    expect(seriesMovedOn({ ...daily, reminder: rang + 3_600_000, reminderBase: rang }, rang)).toBe(false);
    expect(seriesMovedOn(note({ reminder: rang + day }), rang)).toBe(false);
    expect(seriesMovedOn(daily, undefined)).toBe(false);
  });
});
