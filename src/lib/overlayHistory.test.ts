import { afterEach, describe, expect, it, vi } from "vitest";
import { overlayDepth, registerOverlay } from "./overlayHistory";

// jsdom wysyła popstate po `history.back()` asynchronicznie. Czekamy timerem — słuchacz popstate
// też zostałby zatrzymany, tak jak router.
const popped = () => new Promise<void>((r) => setTimeout(r, 50));

describe("overlayHistory — router nie dostaje cofnięcia bez zmiany adresu (M2.2)", () => {
  const router = vi.fn();
  window.addEventListener("popstate", router);
  afterEach(() => router.mockClear());

  it("zamknięcie z interfejsu: popstate zatrzymany przed routerem, okno zamknięte bez drugiego wywołania", async () => {
    const close = vi.fn();
    const unregister = registerOverlay(close);
    expect(overlayDepth()).toBe(1);
    const done = popped();
    unregister();
    await done;
    expect(router).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(overlayDepth()).toBe(0);
  });

  it("„wstecz” systemowe zamyka warstwę i dochodzi do routera", async () => {
    const close = vi.fn();
    const unregister = registerOverlay(close);
    const done = popped();
    window.history.back();
    await done;
    expect(close).toHaveBeenCalledTimes(1);
    expect(router).toHaveBeenCalledTimes(1);
    unregister();
  });

  it("adres zmieniony na wpisie warstwy: cofnięcie z interfejsu idzie do routera", async () => {
    const unregister = registerOverlay(() => {});
    window.history.replaceState(window.history.state, "", "?ustawienia=wyglad");
    const done = popped();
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
    closeCard();
    await popped();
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
    window.history.back();
    await popped();
    closeCard();
    await popped();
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
    closeCard();
    await popped();
    expect(window.location.pathname).toBe("/praca");
    expect(mark()).toBeUndefined();
  });
});
