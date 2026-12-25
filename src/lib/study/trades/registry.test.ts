import { describe, expect, it } from "vitest";
import { cleanCheckItems } from "../entryCheck";
import { cleanKit } from "../kits";
import { foldName } from "../siteKey";
import { cleanStages } from "../stages";
import { cleanStageTemplates } from "../stageTemplates";
import { TRADE_PACKS, tradePack } from "./registry";

/** Wszystkie napisy w paczce razem ze ścieżką, np. `points.types.0.label`. */
function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
}

const unique = (ids: readonly string[]) => expect(new Set(ids).size, ids.join(", ")).toBe(ids.length);

describe("rejestr branż", () => {
  it("bez podanej branży oddaje hydraulika", () => {
    expect(tradePack()).toBe(TRADE_PACKS.hydraulik);
  });
});

// Funkcje `clean…` ucinają to, co przekracza limity, i odrzucają powtórzone id — treść paczki ma przez nie przejść bez zmian.
describe.each(Object.entries(TRADE_PACKS))("paczka „%s” jest kompletna", (_id, pack) => {
  it("etapy: są, mieszczą się w limitach i mają różne id", () => {
    expect(pack.stages.length).toBeGreaterThan(0);
    expect(cleanStages(pack.stages)).toEqual(pack.stages);
  });

  it("każdy etap ma listę i zdjęcia, a listy są tylko dla istniejących etapów", () => {
    expect(Object.keys(pack.stageTemplates).sort()).toEqual(pack.stages.map((s) => s.id).sort());
    expect(cleanStageTemplates(pack.stageTemplates)).toEqual(pack.stageTemplates);
    for (const [id, t] of Object.entries(pack.stageTemplates)) {
      expect(t.checklist.length, id).toBeGreaterThan(0);
      expect(t.photos.length, id).toBeGreaterThan(0);
    }
  });

  it("jest etap odbioru — z niego powstaje lista w protokole", () => {
    expect(pack.stageTemplates).toHaveProperty("odbior");
  });

  it("słowa etapów własnych są bez ogonków i wskazują istniejące listy", () => {
    for (const [word, template] of pack.stageWords) {
      expect(word).toBe(foldName(word));
      expect(pack.stageTemplates, word).toHaveProperty(template);
    }
  });

  it("lista przed wejściem: jest, mieści się w limitach i ma różne id", () => {
    expect(pack.entryCheck.length).toBeGreaterThan(0);
    expect(cleanCheckItems(pack.entryCheck)).toEqual(pack.entryCheck);
  });

  it("punkty: różne id, „Inny” na końcu, a pomieszczenia i zestawy znają swoje typy", () => {
    const types = pack.points.types.map((t) => t.id);
    unique(types);
    expect(types.at(-1)).toBe("inny");
    unique(pack.points.rooms.map((r) => r.id));
    for (const r of pack.points.rooms) expect(types, r.name).toEqual(expect.arrayContaining(r.types));
    unique(pack.kits.map((k) => k.id));
    // `cleanKit` wyrzuca nieznane typy punktów i pozycje bez nazwy.
    for (const k of pack.kits) expect(cleanKit(k)).toEqual(k);
  });

  it("zarobek z GUS ma kwotę z groszami i grupę zawodów, której dotyczy", () => {
    expect(pack.wages.hourly).toBeGreaterThan(20);
    expect(pack.wages.hourly).toBeLessThan(100);
    expect(pack.wages.group.length).toBeGreaterThan(10);
  });

  it("kalkulatory się nie powtarzają", () => {
    unique(pack.calculators);
  });

  it("żaden napis nie jest pusty ani nie ma zbędnych spacji", () => {
    expect(strings(pack).filter(([, s]) => !s || s !== s.trim())).toEqual([]);
  });
});
