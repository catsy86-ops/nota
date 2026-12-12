import { describe, it, expect, vi, afterEach } from "vitest";
import { VT_PAINT_TIMEOUT_MS, resolveDark, revealClip, revealRadius, shouldUseViewTransition, startGuardedTransition } from "./useTheme";

describe("shouldUseViewTransition", () => {
  const base = { supported: true, reduced: false, enabled: true, changed: true };
  it("animuje, gdy wszystko pozwala", () => {
    expect(shouldUseViewTransition(base)).toBe(true);
  });
  it.each([
    ["brak wsparcia", { supported: false }],
    ["reduced motion", { reduced: true }],
    ["efekt wyłączony", { enabled: false }],
    ["pierwsze malowanie", { changed: false }],
  ])("nie animuje: %s", (_n, patch) => {
    expect(shouldUseViewTransition({ ...base, ...patch })).toBe(false);
  });
});

describe("resolveDark", () => {
  it("Zeszyt słucha przełącznika i systemu", () => {
    expect(resolveDark("dark", "zeszyt", false)).toBe(true);
    expect(resolveDark("light", "zeszyt", true)).toBe(false);
    expect(resolveDark("system", "zeszyt", true)).toBe(true);
  });
  it("bez wyboru styl ma schemat, w którym powstał — niezależnie od przełącznika Zeszytu", () => {
    expect(resolveDark("light", "neon", false, {})).toBe(true);
    expect(resolveDark("light", "plan", false, {})).toBe(true);
    expect(resolveDark("dark", "miedz", true, {})).toBe(false);
  });
  it("wybór jasności dla stylu (4.1) wygrywa, „system” idzie za systemem", () => {
    expect(resolveDark("dark", "neon", true, { neon: "light" })).toBe(false);
    expect(resolveDark("light", "miedz", false, { miedz: "dark" })).toBe(true);
    expect(resolveDark("light", "plan", true, { plan: "system" })).toBe(true);
    // Wybór dla jednego stylu nie zmienia innego ani Zeszytu.
    expect(resolveDark("light", "zorza", false, { neon: "light" })).toBe(true);
    expect(resolveDark("light", "zeszyt", false, { neon: "dark" })).toBe(false);
  });
});

describe("revealRadius", () => {
  it("koło od rogu zakrywa przeciwległy róg", () => {
    expect(revealRadius(0, 0, 300, 400)).toBe(500);
    expect(revealRadius(150, 0, 300, 400)).toBe(Math.ceil(Math.hypot(150, 400)));
  });
});

describe("revealClip — kształt wejścia stylu (plan motywów 2.4)", () => {
  it("Plan rozwija się od lewej, Matryca z góry, Hydraulika od dołu", () => {
    expect(revealClip("plan", 10, 10, 300, 400)).toEqual(["inset(0 100% 0 0)", "inset(0 0 0 0)"]);
    expect(revealClip("matrix", 10, 10, 300, 400)[0]).toBe("inset(0 0 100% 0)");
    expect(revealClip("hydraulika", 10, 10, 300, 400)[0]).toBe("inset(100% 0 0 0)");
  });
  it("Miedź rośnie kołem z prawego dolnego rogu", () => {
    expect(revealClip("miedz", 10, 10, 300, 400)).toEqual(["circle(0px at 300px 400px)", "circle(500px at 300px 400px)"]);
  });
  it("pozostałe style i zmiana jasności — koło od miejsca kliknięcia", () => {
    expect(revealClip("neon", 0, 0, 300, 400)).toEqual(["circle(0px at 0px 0px)", "circle(500px at 0px 0px)"]);
    expect(revealClip(null, 0, 0, 300, 400)[1]).toBe("circle(500px at 0px 0px)");
  });
});

describe("startGuardedTransition — przejście, które nie wywoła zmiany (WebKit w CI)", () => {
  afterEach(() => { vi.useRealTimers(); });
  const fakeVT = () => ({ ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: vi.fn() });

  it("zwykłe przejście: paint raz, bez awaryjnego wywołania", () => {
    vi.useFakeTimers();
    const paint = vi.fn(), stuck = vi.fn();
    startGuardedTransition((cb) => { cb(); return fakeVT(); }, paint, stuck);
    vi.advanceTimersByTime(VT_PAINT_TIMEOUT_MS + 1);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(stuck).not.toHaveBeenCalled();
  });

  it("zawieszone przejście: po czasie pomija animację i maluje; spóźnione wywołanie nic nie robi", () => {
    vi.useFakeTimers();
    const paint = vi.fn(), stuck = vi.fn();
    let late: () => void = () => {};
    const vt = fakeVT();
    startGuardedTransition((cb) => { late = cb; return vt; }, paint, stuck);
    vi.advanceTimersByTime(VT_PAINT_TIMEOUT_MS - 1);
    expect(paint).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(vt.skipTransition).toHaveBeenCalled();
    expect(paint).toHaveBeenCalledTimes(1);
    expect(stuck).toHaveBeenCalledTimes(1);
    late();
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it("wyjątek z API: maluje od razu i zwraca null", () => {
    const paint = vi.fn(), stuck = vi.fn();
    expect(startGuardedTransition(() => { throw new Error("InvalidStateError"); }, paint, stuck)).toBeNull();
    expect(paint).toHaveBeenCalledTimes(1);
    expect(stuck).toHaveBeenCalledTimes(1);
  });
});
