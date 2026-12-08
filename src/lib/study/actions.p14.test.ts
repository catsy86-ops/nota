import { describe, it, expect, beforeEach, vi } from "vitest";
import { getStudy, setSite, addJournalEntry, siteDirectoryOf, setSiteSignature, addCustomTopic, removeCustomTopic, addCustomQuestion } from "./store";
import { findSiteByName } from "./sites";
import { resetStudyForTests } from "./data";
import { applySpokenEntry } from "./spokenEntryApply";
import { FITTING_SUGGESTIONS } from "./fittings";
import { yjsStore } from "@/lib/yjsStore";

// P1.4 (plan Pracy 2026-12-08): funkcje Pracy bez własnych testów.

const HASH = "b".repeat(64);

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
});

function lipowa(): string {
  setSite("Lipowa 5");
  addJournalEntry({ kind: "note", topic: null, text: "start" }, 1000);
  return findSiteByName(siteDirectoryOf(getStudy()), "Lipowa 5")!.id;
}
const card = (id: string) => siteDirectoryOf(getStudy()).find((s) => s.id === id)!;

describe("setSiteSignature", () => {
  it("zapisuje oczyszczony podpis, null go zdejmuje, uszkodzony nie zapisuje", () => {
    const id = lipowa();
    setSiteSignature(id, { image: HASH, name: "Jan\u202E Kowalski", at: 5 });
    expect(card(id).signature).toEqual({ image: HASH, name: "Jan Kowalski", at: 5 });
    setSiteSignature(id, null);
    expect(card(id).signature).toBeUndefined();
    setSiteSignature(id, { image: "zly", name: "X", at: 5 });
    expect(card(id).signature).toBeUndefined();
  });

  it("nieznana budowa — bez zmian", () => {
    setSiteSignature("brak", { image: HASH, name: "X", at: 5 });
    expect(siteDirectoryOf(getStudy())).toEqual([]);
  });
});

describe("addCustomTopic / removeCustomTopic", () => {
  it("pusta nazwa to null; usunięcie tematu zabiera jego pytania", () => {
    expect(addCustomTopic("   ")).toBeNull();
    const topic = addCustomTopic(" Pompy ciepła ")!;
    expect(topic.title).toBe("Pompy ciepła");
    const q = addCustomQuestion({ topic: topic.id, question: "Co to COP?", correct: "Sprawność", wrong: ["Moc", "Prąd", "Ciśnienie"], explanation: "" });
    expect(q).not.toBeNull();
    expect(getStudy().custom).toHaveLength(2);
    removeCustomTopic(topic.id);
    expect(getStudy().custom).toEqual([]);
  });
});

describe("applySpokenEntry", () => {
  const deps = () => {
    let text = "";
    const d = {
      setText: vi.fn((next: string | ((p: string) => string)) => { text = typeof next === "function" ? next(text) : next; }),
      recentSites: ["Lipowa 5"], knownFittings: [...FITTING_SUGGESTIONS], site: "",
      dir: siteDirectoryOf(getStudy()), pickSite: vi.fn(), patch: vi.fn(), getForm: () => ({ fittings: [] }),
    };
    return { d, text: () => text };
  };

  it("zwykłe zdanie dopisuje się do tekstu, bez pól", () => {
    const { d, text } = deps();
    applySpokenEntry("Wymieniłem kolano przy pionie", d);
    expect(text()).toBe("Wymieniłem kolano przy pionie");
    expect(d.patch).not.toHaveBeenCalled();
  });

  it("wypowiedź z budową, rodzajem i kształtką trafia do pól", () => {
    const { d, text } = deps();
    applySpokenEntry("lipowa problem przeciek przy trójniku kolano 16 cztery sztuki", d);
    expect(d.pickSite).toHaveBeenCalledWith("Lipowa 5");
    expect(d.patch).toHaveBeenCalledWith({ kind: "problem" });
    expect(d.patch).toHaveBeenCalledWith({ fittings: [{ name: "Kolano 16", qty: 4 }] });
    expect(text()).toBe("przeciek przy trójniku");
  });

  it("pusta wypowiedź nic nie robi", () => {
    const { d } = deps();
    applySpokenEntry("", d);
    expect(d.setText).not.toHaveBeenCalled();
  });
});
