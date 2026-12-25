import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FILE_PICK_MAX_MS, HOLD_GRACE_MS, holdAutoUpdate, idleFor, mayReloadAfterSwap, trackActivity, updateHeld } from "./autoUpdate";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 25, 12));
  trackActivity();
});

afterEach(() => {
  // Blokady są w module: godzina później każda wygasła.
  updateHeld(Date.now() + 60 * 60_000);
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe("holdAutoUpdate — wstrzymanie samoczynnej podmiany", () => {
  it("trzyma do zwolnienia i jeszcze chwilę, żeby plik zdążył się zapisać", () => {
    const release = holdAutoUpdate(5 * 60_000);
    pass(4 * 60_000);
    expect(updateHeld()).toBe(true);
    release();
    expect(idleFor()).toBe(0);
    pass(HOLD_GRACE_MS - 1);
    expect(updateHeld()).toBe(true);
    pass(1);
    expect(updateHeld()).toBe(false);
  });

  it("niezwolniona wygasa sama", () => {
    holdAutoUpdate(60_000);
    pass(60_000);
    expect(updateHeld()).toBe(false);
  });
});

describe("wybór pliku (aparat, galeria)", () => {
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    // Bez okna wyboru w teście; nasłuch i tak widzi kliknięcie.
    input.addEventListener("click", (e) => e.preventDefault());
    document.body.append(input);
    input.click();
    return input;
  };

  it.each(["change", "cancel"])("od kliknięcia pola do „%s”", (type) => {
    expect(updateHeld()).toBe(false);
    const input = pick();
    pass(5 * 60_000);
    expect(updateHeld()).toBe(true);
    input.dispatchEvent(new Event(type, { bubbles: true }));
    pass(HOLD_GRACE_MS);
    expect(updateHeld()).toBe(false);
  });

  it("bez „change” i „cancel” (pole zniknęło z ekranu) kończy ją dotyk strony", () => {
    pick().remove();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    pass(HOLD_GRACE_MS);
    expect(updateHeld()).toBe(false);
  });

  it("bez żadnego zdarzenia wygasa po limicie", () => {
    pick();
    pass(FILE_PICK_MAX_MS);
    expect(updateHeld()).toBe(false);
  });

  it("zwykły przycisk niczego nie wstrzymuje", () => {
    const b = document.createElement("button");
    document.body.append(b);
    b.click();
    expect(updateHeld()).toBe(false);
  });
});

/** Krok 1.G: nowa wersja włączona w innej karcie nie przeładowuje tej, w której trwa praca. */
describe("przeładowanie po podmianie w innej karcie", () => {
  const idle = { unsaved: false, busy: false, hidden: false, idleMs: 10 * 60_000 };
  it("czeka na zapis, zamknięcie okna i chwilę bezczynności", () => {
    expect(mayReloadAfterSwap(idle)).toBe(true);
    expect(mayReloadAfterSwap({ ...idle, unsaved: true })).toBe(false);
    expect(mayReloadAfterSwap({ ...idle, busy: true })).toBe(false);
    expect(mayReloadAfterSwap({ ...idle, idleMs: 0 })).toBe(false);
    expect(mayReloadAfterSwap({ ...idle, idleMs: 0, hidden: true })).toBe(true);
  });
});
