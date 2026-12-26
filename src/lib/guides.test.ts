import { beforeEach, describe, expect, it } from "vitest";
import { GUIDES_SEEN_KEY, guideSeen, IOS_INSTALL_STEP, markGuideSeen, shouldAutoShow, TOUR_STEPS, TRADE_STEPS, WORK_STEPS } from "./guides";

describe("samouczek: karty i stan „widziane”", () => {
  beforeEach(() => localStorage.clear());

  it("4.1: na start pytanie i „Gotowe”", () => {
    expect(TOUR_STEPS.map((x) => x.id)).toEqual(["welcome", "ready"]);
  });

  it("id kart są unikalne (klucze kropek i animacji)", () => {
    const all = [IOS_INSTALL_STEP, ...TOUR_STEPS, ...WORK_STEPS, ...TRADE_STEPS].map((s) => s.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("widziane: zapis per przewodnik, śmieci w pamięci nie psują", () => {
    expect(guideSeen("work")).toBe(false);
    markGuideSeen("work");
    expect(guideSeen("work")).toBe(true);
    expect(guideSeen("shifts-hint")).toBe(false);
    localStorage.setItem(GUIDES_SEEN_KEY, "nie json");
    expect(guideSeen("work")).toBe(false);
    markGuideSeen("shifts-hint");
    expect(guideSeen("shifts-hint")).toBe(true);
  });

  it("w testach automatycznych bez wymuszenia nie pokazuje się sam", () => {
    expect(shouldAutoShow("work", { webdriver: true, forced: false })).toBe(false);
    expect(shouldAutoShow("work", { webdriver: true, forced: true })).toBe(true);
    expect(shouldAutoShow("work", { webdriver: false, forced: false })).toBe(true);
    markGuideSeen("work");
    expect(shouldAutoShow("work", { webdriver: false, forced: false })).toBe(false);
  });
});
