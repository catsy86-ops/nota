import { describe, expect, it, vi } from "vitest";

async function loadFresh(raw: string | null) {
  localStorage.clear();
  if (raw !== null) localStorage.setItem("kaczy.todayCards.v1", raw);
  vi.resetModules();
  return import("./todayCards");
}

describe("karty na Dziś (D-2)", () => {
  it("bez zapisu obie karty są włączone", async () => {
    const m = await loadFresh(null);
    expect(m.todayCardsStore.get()).toMatchObject({ brainTraining: true, weeklyReview: true });
  });

  it("wyłączenie jednej karty nie rusza drugiej", async () => {
    const m = await loadFresh(null);
    m.setTodayCard("weeklyReview", false);
    expect(m.todayCardsStore.get()).toMatchObject({ brainTraining: true, weeklyReview: false });
  });

  it("uszkodzone pola wracają do domyślnych, nie wyłączają karty przypadkiem", async () => {
    const m = await loadFresh(JSON.stringify({ brainTraining: "nie", weeklyReview: false }));
    expect(m.todayCardsStore.get()).toMatchObject({ brainTraining: true, weeklyReview: false });
  });

  it("DZ5: zapis sprzed kolejności dostaje domyślną, a ukryte karty zostają ukryte", async () => {
    const m = await loadFresh(JSON.stringify({ brainTraining: false, weeklyReview: true }));
    expect(m.todayCardsStore.get()).toEqual({ ...m.TODAY_CARDS_DEFAULTS, brainTraining: false });
  });

  it("DZ5: przesunięcie karty zmienia kolejność; na krańcach nic się nie dzieje", async () => {
    const m = await loadFresh(null);
    m.moveTodayCard("shift", -1);
    expect(m.todayCardsStore.get().order).toEqual(m.TODAY_CARDS_DEFAULTS.order);
    m.moveTodayCard("shift", 1);
    expect(m.todayCardsStore.get().order.slice(0, 2)).toEqual(["timeline", "shift"]);
  });

  it("DZ5: z zapisanej kolejności wypadają obce i powtórzone klucze, a brakujące karty trafiają na koniec", async () => {
    const m = await loadFresh(JSON.stringify({ order: ["due", "obca", "due", 5, "shift"] }));
    const { order } = m.todayCardsStore.get();
    expect(order.slice(0, 2)).toEqual(["due", "shift"]);
    expect([...order].sort()).toEqual([...m.TODAY_CARDS_DEFAULTS.order].sort());
  });
});
