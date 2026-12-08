import { afterEach, describe, expect, it } from "vitest";
import { prefersReducedMotion } from "./motion";

describe("prefersReducedMotion (P1.3)", () => {
  afterEach(() => { delete document.documentElement.dataset.motion; });

  it("zestaw albo wybór użytkownika (`data-motion`) wygrywa z systemem", () => {
    document.documentElement.dataset.motion = "reduced";
    expect(prefersReducedMotion()).toBe(true);
    document.documentElement.dataset.motion = "full";
    expect(prefersReducedMotion()).toBe(false);
  });
});
