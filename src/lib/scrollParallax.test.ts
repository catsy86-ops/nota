import { describe, expect, it } from "vitest";
import { PARALLAX_VAR, scrollOffset, startScrollParallax } from "./scrollParallax";

describe("scrollOffset", () => {
  it("bierze przewinięcie z elementu, a dla dokumentu z window", () => {
    const el = document.createElement("div");
    Object.defineProperty(el, "scrollTop", { value: 240, configurable: true });
    expect(scrollOffset(el)).toBe(240);
    expect(scrollOffset(document)).toBe(window.scrollY);
    expect(scrollOffset(null)).toBe(window.scrollY);
  });
});

describe("startScrollParallax", () => {
  it("ustawia zmienną na tle (nie na <html>) przy przewinięciu i sprząta ją po zakończeniu", async () => {
    const root = document.createElement("html");
    root.dataset.skin = "zorza";
    const grid = document.createElement("div");
    grid.className = "paper-grid";
    root.appendChild(grid);
    const stop = startScrollParallax(root);
    const el = document.createElement("div");
    Object.defineProperty(el, "scrollTop", { value: 90, configurable: true });
    el.dispatchEvent(new Event("scroll"));
    document.body.appendChild(el);
    // Zdarzenie przechwytywane z elementu w drzewie dokumentu.
    el.dispatchEvent(new Event("scroll", { bubbles: true }));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(grid.style.getPropertyValue(PARALLAX_VAR)).toBe("90");
    // C1 8.3: `<html>` bez zmiennej — jej zmiana unieważniała styl całego drzewa przy każdej klatce.
    expect(root.style.getPropertyValue(PARALLAX_VAR)).toBe("");
    stop();
    expect(grid.style.getPropertyValue(PARALLAX_VAR)).toBe("");
    el.remove();
  });

  it("poza stylem Zorza nie ustawia zmiennej (M2.1: zmiana na <html> unieważniała styl całego drzewa)", async () => {
    const root = document.createElement("html");
    root.dataset.skin = "zeszyt";
    const grid = document.createElement("div");
    grid.className = "paper-grid";
    root.appendChild(grid);
    const stop = startScrollParallax(root);
    const el = document.createElement("div");
    Object.defineProperty(el, "scrollTop", { value: 90, configurable: true });
    document.body.appendChild(el);
    el.dispatchEvent(new Event("scroll", { bubbles: true }));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(root.style.getPropertyValue(PARALLAX_VAR)).toBe("");
    expect(grid.style.getPropertyValue(PARALLAX_VAR)).toBe("");
    stop();
    el.remove();
  });
});
