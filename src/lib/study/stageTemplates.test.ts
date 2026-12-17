import { describe, expect, it } from "vitest";
import { acceptanceChecklist, hasCheckLine, stageTemplate, toggleCheckLine } from "./stageTemplates";

describe("szablony wpisu per etap (P2.9)", () => {
  it("etap domyślny ma swój szablon; własny dopasowany po słowie w nazwie", () => {
    expect(stageTemplate({ id: "proba", name: "Próba szczelności" })?.photos).toContain("Manometr na początku");
    expect(stageTemplate({ id: "s-x1", name: "Druga próba ciśnienia" })?.checklist).toContain("Czas trwania");
    expect(stageTemplate({ id: "s-x2", name: "Malowanie" })).toBeNull();
  });

  it("punkt dopisuje się linią i znika przy drugim stuknięciu", () => {
    let t = toggleCheckLine("Próba pionu", "Czas trwania");
    expect(t).toBe("Próba pionu\n✓ Czas trwania");
    expect(hasCheckLine(t, "Czas trwania")).toBe(true);
    t = toggleCheckLine(t, "Czas trwania");
    expect(t).toBe("Próba pionu");
    expect(toggleCheckLine("", "Wynik")).toBe("✓ Wynik");
  });
});

describe("lista kontrolna przed odbiorem (P3.3)", () => {
  it("pozycje szablonu „Odbiór”, odhaczone z linii ✓ we wpisach tego etapu; bez etapu odbioru — null", () => {
    const stages = [{ id: "woda", name: "Rozprowadzenie wody" }, { id: "x1", name: "Odbiór końcowy" }];
    const list = acceptanceChecklist(stages, [
      { stage: "x1", text: "Sprawdzone\n✓ Syfony zalane wodą" },
      { stage: "woda", text: "✓ Baterie bez przecieków" },
    ])!;
    expect(list.find((c) => c.item === "Syfony zalane wodą")?.done).toBe(true);
    expect(list.find((c) => c.item === "Baterie bez przecieków")?.done).toBe(false);
    expect(list.map((c) => c.item)).toContain("Zawory odcinające opisane");
    expect(acceptanceChecklist([{ id: "woda", name: "Woda" }], [])).toBeNull();
  });
});

describe("własne szablony etapów (B2.9)", () => {
  it("klucz: wbudowany, po słowie, a dla etapu bez dopasowania — po nazwie; własny wygrywa", async () => {
    const { stageTemplate, stageTemplateKey, cleanStageTemplates } = await import("./stageTemplates");
    expect(stageTemplateKey({ id: "proba", name: "Próba" })).toBe("proba");
    expect(stageTemplateKey({ id: "x1", name: "Druga próba ciśnienia" })).toBe("proba");
    expect(stageTemplateKey({ id: "x2", name: "Montaż pompy" })).toBe("name:montaz pompy");
    const own = { checklist: ["Ciśnienie 10 bar"], photos: [] };
    expect(stageTemplate({ id: "proba", name: "Próba" }, { proba: own })).toEqual(own);
    expect(stageTemplate({ id: "x2", name: "Montaż pompy" })).toBeNull();
    expect(stageTemplate({ id: "x2", name: "Montaż pompy" }, { "name:montaz pompy": own })).toEqual(own);
    expect(cleanStageTemplates({ proba: { checklist: [" a  b ", 5, ""], photos: "x" }, __proto__: {} })).toEqual({ proba: { checklist: ["a b"], photos: [] } });
    expect(cleanStageTemplates([])).toBeNull();
  });
});
