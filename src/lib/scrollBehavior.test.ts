import { describe, expect, it, vi } from "vitest";
import { scrollToStartWithin } from "./scrollBehavior";

const rect = (top: number) => ({ top, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

describe("scrollToStartWithin", () => {
  it("przewija tylko najbliższy przewijany kontener, z marginesem przewijania", () => {
    const outer = document.createElement("div");
    const box = document.createElement("div");
    const el = document.createElement("section");
    outer.appendChild(box);
    box.appendChild(el);
    document.body.appendChild(outer);
    box.style.overflowY = "auto";
    el.style.scrollMarginTop = "8px";
    Object.defineProperty(box, "scrollHeight", { value: 2000 });
    Object.defineProperty(box, "clientHeight", { value: 600 });
    box.scrollTop = 100;
    box.getBoundingClientRect = () => rect(50);
    el.getBoundingClientRect = () => rect(450);
    box.scrollTo = vi.fn() as unknown as typeof box.scrollTo;
    outer.scrollTo = vi.fn() as unknown as typeof outer.scrollTo;

    scrollToStartWithin(el, "auto");

    expect(box.scrollTo).toHaveBeenCalledWith({ top: 100 + 450 - 50 - 8, behavior: "auto" });
    expect(outer.scrollTo).not.toHaveBeenCalled();
    outer.remove();
  });

  it("okno pomniejszone animacją otwarcia: cel liczy się w rozmiarze docelowym", () => {
    const box = document.createElement("div");
    const el = document.createElement("section");
    box.appendChild(el);
    document.body.appendChild(box);
    box.style.overflowY = "auto";
    for (const [k, value] of Object.entries({ scrollHeight: 14000, clientHeight: 600, offsetHeight: 600 })) Object.defineProperty(box, k, { value });
    // Skala 0,95: pudełko ma na ekranie 570 px, a nagłówek odległy o 9000 px wygląda na odległy o 8550.
    box.getBoundingClientRect = () => ({ ...rect(100), height: 570 });
    el.getBoundingClientRect = () => rect(100 + 9000 * 0.95);
    box.scrollTo = vi.fn() as unknown as typeof box.scrollTo;

    scrollToStartWithin(el, "auto");

    expect((box.scrollTo as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0].top).toBeCloseTo(9000, 5);
    box.remove();
  });

  it("bez przewijanego przodka używa scrollIntoView", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    el.scrollIntoView = vi.fn();
    scrollToStartWithin(el, "smooth");
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    el.remove();
  });
});
