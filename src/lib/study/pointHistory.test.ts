import { describe, expect, it } from "vitest";
import type { JournalEntry } from "./journalEntry";
import { pointHistory } from "./pointHistory";

const e = (id: string, at: number, over: Partial<JournalEntry> = {}) =>
  ({ id, at, kind: "ok", topic: null, text: "", site: "Lipowa", siteId: "lipowa", checked: [], images: [], ...over }) as JournalEntry;

describe("historia punktu (P4.2)", () => {
  it("kroki i wpisy punktu od najstarszego; problem z rozwiązaniem i zdjęciami po naprawie; obce punkty pominięte", () => {
    const points = [{ id: "p1", type: "umywalka", steps: { podejscie: 10, proba: 40 } }];
    const h = pointHistory([
      e("photo", 20, { point: "p1", images: ["a".repeat(64)] }),
      e("leak", 50, { point: "p1", kind: "problem", text: "Przeciek pod umywalką", resolved: 60, solution: "dokręcone", after: ["b".repeat(64)] }),
      e("other", 30, { point: "p2", text: "Inny punkt" }),
      e("site", 35, { text: "Bez punktu" }),
    ], points);
    expect(h.map((x) => [x.at, x.kind, x.title])).toEqual([
      [10, "step", "Odhaczono: podejście"], [20, "entry", "Zrobione"], [40, "step", "Odhaczono: próba"], [50, "entry", "Problem"],
    ]);
    expect(h[3]).toMatchObject({ text: "Przeciek pod umywalką", problem: { resolved: 60, solution: "dokręcone" }, images: ["b".repeat(64)], point: "Umywalka" });
  });

  it("pusty punkt — pusta historia", () => {
    expect(pointHistory([], [{ id: "p1", type: "zlew", steps: {} }])).toEqual([]);
  });
});
