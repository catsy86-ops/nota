import { afterEach, describe, expect, it, vi } from "vitest";
import { overlayDepth, registerOverlay } from "./overlayHistory";

// jsdom wysyła popstate po `history.back()` asynchronicznie, w dwóch krokach `setTimeout(0)`. Stały czas
// czekania nie wystarczał na obciążonym komputerze: spóźnione zdarzenie przechodziło do następnego testu.
// Czekamy więc na samo zdarzenie. Licznik musi stać przed słuchaczem modułu (stąd `vi.hoisted`, przed importami),
// bo ten potrafi zatrzymać popstate tak, że późniejsi słuchacze go nie dostają.
const popstate = vi.hoisted(() => {
  const waiting: (() => void)[] = [];
  window.addEventListener("popstate", () => waiting.shift()?.());
  return {
    /** Obiecaj przed działaniem, które cofa historię; `count` — ile zdarzeń ma przyjść. */
    next(count = 1): Promise<unknown> {
      return Promise.all(Array.from({ length: count }, () => new Promise<void>((r) => waiting.push(r))));
    },
  };
});

describe("overlayHistory — router nie dostaje cofnięcia bez zmiany adresu (M2.2)", () => {
  const router = vi.fn();
  window.addEventListener("popstate", router);
  afterEach(() => router.mockClear());

  it("zamknięcie z interfejsu: popstate zatrzymany przed routerem, okno zamknięte bez drugiego wywołania", async () => {
    const close = vi.fn();
    const unregister = registerOverlay(close);
    expect(overlayDepth()).toBe(1);
    const done = popstate.next();
    unregister();
    await done;
    expect(router).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(overlayDepth()).toBe(0);
  });

  it("„wstecz” systemowe zamyka warstwę i dochodzi do routera", async () => {
    const close = vi.fn();
    const unregister = registerOverlay(close);
    const done = popstate.next();
    window.history.back();
    await done;
    expect(close).toHaveBeenCalledTimes(1);
    expect(router).toHaveBeenCalledTimes(1);
    unregister();
  });

  it("adres zmieniony na wpisie warstwy: cofnięcie z interfejsu idzie do routera", async () => {
    const unregister = registerOverlay(() => {});
    window.history.replaceState(window.history.state, "", "?ustawienia=wyglad");
    const done = popstate.next();
    unregister();
    await done;
    expect(router).toHaveBeenCalledTimes(1);
  });

  const mark = () => (window.history.state as { __overlay?: number } | null)?.__overlay;

  it("okno zamknięte pod następnym nie zostawia wpisu: zamknięcie z interfejsu", async () => {
    window.history.pushState(null, "", "/klienci");
    const closeForm = registerOverlay(() => {});
    const closeCard = registerOverlay(() => {});
    closeForm();
    const done = popstate.next();
    closeCard();
    await done;
    expect(mark()).toBeUndefined();
    expect(window.location.pathname).toBe("/klienci");
    expect(router).not.toHaveBeenCalled();
  });

  it("okno zamknięte pod następnym nie zostawia wpisu: „wstecz” systemowe", async () => {
    window.history.pushState(null, "", "/klienci");
    const close = vi.fn();
    const closeForm = registerOverlay(() => {});
    const closeCard = registerOverlay(close);
    closeForm();
    // Dwa zdarzenia: „wstecz” użytkownika i nasze cofnięcie przejętego wpisu.
    const done = popstate.next(2);
    window.history.back();
    await done;
    const go = vi.spyOn(window.history, "go");
    closeCard();
    expect(go).not.toHaveBeenCalled();
    go.mockRestore();
    expect(close).toHaveBeenCalledTimes(1);
    expect(mark()).toBeUndefined();
    expect(window.location.pathname).toBe("/klienci");
  });

  it("przejście na inny adres między oknami: zamknięcie drugiego nie cofa za ten adres", async () => {
    window.history.pushState(null, "", "/klienci");
    const closeForm = registerOverlay(() => {});
    window.history.pushState(null, "", "/praca");
    const closeCard = registerOverlay(() => {});
    closeForm();
    const done = popstate.next();
    closeCard();
    await done;
    expect(window.location.pathname).toBe("/praca");
    expect(mark()).toBeUndefined();
  });
});
