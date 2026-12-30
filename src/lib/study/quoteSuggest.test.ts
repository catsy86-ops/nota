import { describe, expect, it } from "vitest";
import { isLength, materialChips, suggestPrice } from "./quoteSuggest";

const pricing = { items: [{ id: "p1", name: "WC podwieszane", price: 350, pointType: "H-4", createdAt: 1 }] };

describe("podpowiedzi do wyceny (4.2)", () => {
  it("chipy materiału: tylko kształtki z katalogu, które mają cenę, z poprawną nazwą", () => {
    expect(materialChips({})).toEqual([]);
    expect(materialChips({ "trojnik 16": 6, "kolano 16": 4.5, "inna rzecz": 1 })).toEqual([
      { name: "Kolano 16", price: 4.5, unit: "szt." },
      { name: "Trójnik 16", price: 6, unit: "szt." },
    ]);
  });

  it("cena po nazwie: materiał z cennika kształtek, robocizna z cennika robocizny, bez ogonków i wielkości liter", () => {
    expect(suggestPrice("material", "  TRÓJNIK  16 ", pricing, { "trojnik 16": 6 })).toEqual({ price: 6, unit: "szt." });
    expect(suggestPrice("labor", "wc Podwieszane", pricing, {})).toEqual({ price: 350 });
    // Rodzaje się nie mieszają: robocizna nie bierze ceny materiału i odwrotnie.
    expect(suggestPrice("labor", "trójnik 16", pricing, { "trojnik 16": 6 })).toBeUndefined();
    expect(suggestPrice("material", "wc podwieszane", pricing, {})).toBeUndefined();
    expect(suggestPrice("material", "   ", pricing, { "": 3 })).toBeUndefined();
  });

  it("rury i przewody są w metrach, reszta w sztukach (B3)", () => {
    expect(materialChips({ "rura pex 16×2": 4, "kolano 16": 4.5 })).toEqual([
      { name: "Kolano 16", price: 4.5, unit: "szt." },
      { name: "Rura PEX 16×2", price: 4, unit: "m" },
    ]);
    expect(materialChips({ "przewod ydyp 3×2,5": 5, "puszka 60 gleboka": 2 }, "elektryk")).toEqual([
      { name: "Puszka 60 głęboka", price: 2, unit: "szt." },
      { name: "Przewód YDYp 3×2,5", price: 5, unit: "m" },
    ]);
    // Rura spoza listy startowej, ale z katalogu systemów.
    expect(suggestPrice("material", "Rura Cu 22", pricing, { "rura cu 22": 30 })).toEqual({ price: 30, unit: "m" });
    // Własna nazwa: metry dopiero, gdy była we wpisach jako rura.
    const own = { "waz ogrodowy": 8 };
    expect(suggestPrice("material", "Wąż ogrodowy", pricing, own)).toEqual({ price: 8, unit: "szt." });
    expect(suggestPrice("material", "Wąż ogrodowy", pricing, own, new Set(["waz ogrodowy"]))).toEqual({ price: 8, unit: "m" });
  });

  it("robocizna bierze jednostkę z cennika (B3)", () => {
    const painting = { items: [{ id: "p2", name: "Malowanie", price: 25, unit: "m²", pointType: "ogólny", createdAt: 1 }] };
    expect(suggestPrice("labor", "malowanie", painting, {})).toEqual({ price: 25, unit: "m²" });
  });
});

describe("isLength: jednostka materiału wpisanego ręcznie", () => {
  it.each(["Rura PEX 16", "rury miedziane", "Przewód YDYp 3×2,5", "Kabel ziemny", "Otulina 22"])("„%s” liczy się na metry", (name) => expect(isLength(name)).toBe(true));
  it.each(["Kolano 16", "Uchwyt do rury", "Rurarz", "", "Bateria", "Wężyk do baterii"])("„%s” na sztuki", (name) => expect(isLength(name)).toBe(false));
  it("własna rura z wpisów też", () => expect(isLength("Alupex 20", new Set(["alupex 20"]))).toBe(true));
});
