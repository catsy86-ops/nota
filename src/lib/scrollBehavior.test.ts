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

  it("bez przewijanego przodka używa scrollIntoView", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    el.scrollIntoView = vi.fn();
    scrollToStartWithin(el, "smooth");
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    el.remove();
  });
});
