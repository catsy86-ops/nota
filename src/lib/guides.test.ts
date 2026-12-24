import { beforeEach, describe, expect, it } from "vitest";
import { GUIDES_SEEN_KEY, guideSeen, markGuideSeen, readyTips, shouldAutoShow, TOUR_STEPS, TRADE_STEPS, WORK_STEPS, type Interest } from "./guides";

describe("samouczek: karty i stan „widziane”", () => {
  beforeEach(() => localStorage.clear());

  it("U15: trzy karty na start — działy, styl, gotowe", () => {
    expect(TOUR_STEPS.map((x) => x.id)).toEqual(["welcome", "style", "ready"]);
  });

  it("karta „Gotowe”: tylko wybrane działy, w stałej kolejności, inne miejsce na telefonie", () => {
    const ids = (s: Interest[]) => readyTips(new Set(s), false).map((x) => x.id);
    expect(ids([])).toEqual([]);
    expect(ids(["work", "today"])).toEqual(["today", "work"]);
    expect(readyTips(new Set<Interest>(["shifts"]), true)[0].where).toContain("Więcej");
    expect(readyTips(new Set<Interest>(["shifts"]), false)[0].where).toContain("panelu");
  });

  it("id kart są unikalne (klucze kropek i animacji)", () => {
    const all = [...TOUR_STEPS, ...WORK_STEPS, ...TRADE_STEPS].map((s) => s.id);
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
