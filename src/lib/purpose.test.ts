import { beforeEach, describe, expect, it } from "vitest";
import { applyPurpose, purposeOf, PURPOSES, whereTips } from "./purpose";
import { hiddenViewsStore } from "./hiddenViews";
import { todayCardsStore } from "./todayCards";
import { bottomSlotStore, setBottomSlot } from "./bottomSlot";

beforeEach(() => { hiddenViewsStore.set([]); setBottomSlot("reminders"); });

describe("do czego użyjesz NOTEK (4.1)", () => {
  it("każda odpowiedź odczytuje się z ustawień, które sama zapisała", () => {
    expect(purposeOf(hiddenViewsStore.get())).toBe("all");
    for (const p of [...PURPOSES].reverse()) { applyPurpose(p); expect(purposeOf(hiddenViewsStore.get())).toBe(p); }
    expect(purposeOf(["debts"])).toBeNull();
  });

  it("Praca chowa Długi i Ćwiczenia i staje na dolnym pasku; Notatki chowają Pracę", () => {
    applyPurpose("work");
    expect(hiddenViewsStore.get()).toEqual(["debts", "cwiczenia"]);
    expect(bottomSlotStore.get()).toBe("study");
    applyPurpose("notes");
    expect(hiddenViewsStore.get()).toContain("study");
    expect(bottomSlotStore.get()).toBe("reminders");
  });

  it("„Trening mózgu” na Dziś znika przy Pracy i wraca po zmianie odpowiedzi", () => {
    applyPurpose("work");
    expect(todayCardsStore.get().brainTraining).toBe(false);
    applyPurpose("all");
    expect(todayCardsStore.get().brainTraining).toBe(true);
  });

  it("ta sama odpowiedź drugi raz nie rusza własnego wyboru paska", () => {
    setBottomSlot("calendar");
    applyPurpose("all");
    expect(bottomSlotStore.get()).toBe("calendar");
  });

  it("„Gotowe” mówi, gdzie są widoczne działy", () => {
    expect(whereTips(["shifts", "study"], "reminders", true).map((t) => [t.label, t.where])).toEqual([["Dziś", "na dolnym pasku"], ["Terminy", "na dolnym pasku"]]);
    expect(whereTips([], "study", true).find((t) => t.id === "reminders")!.where).toContain("Więcej");
    expect(whereTips([], "study", false).every((t) => t.where === "w panelu po lewej")).toBe(true);
  });
});
