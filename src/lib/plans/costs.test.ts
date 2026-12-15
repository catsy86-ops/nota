import { describe, expect, it } from "vitest";
import { costLines, moneyText, priceKeyItem, priceKeyPipe, priceKeySymbol } from "./costs";
import type { PipeRow, PlanSummary, SymbolRow } from "./summary";
import type { MaterialItem } from "./model";
import { cleanPrices, cleanProject } from "./model";

const pipe = (status: PipeRow["status"], meters: number | null, diameterMm = 16): PipeRow => ({ key: `${status}|cold|${diameterMm}`, status, system: "cold", diameterMm, meters, pixels: 100, routeIds: ["r"] });
const sym = (verified: boolean, count: number): SymbolRow => ({ key: `${verified}|elbow|cold`, type: "elbow", system: "cold", count, verified, symbolIds: [] });
const item = (id: string, verified: boolean): MaterialItem => ({ id, category: "ręczne", description: `Zawór ${id}`, quantity: 2, unit: "szt", verified, at: 1 });
const summary = (over: Partial<PlanSummary> = {}): PlanSummary => ({
  pipes: { confirmed: [pipe("confirmed", 10)], estimated: [pipe("estimated", 2.5)], noScale: [pipe("noScale", null)], unverified: [pipe("unverified", 4)] },
  symbols: { verified: [sym(true, 3)], unverified: [sym(false, 9)] },
  items: [item("a", true), item("b", false)],
  hasScale: true,
  ...over,
});

describe("costLines (P1: koszty zestawienia)", () => {
  it("ta sama rura z pomiarem i szacunkowo to jedna pozycja; bez skali i do weryfikacji się nie liczą", () => {
    const { lines } = costLines(summary(), {});
    const pipes = lines.filter((l) => l.key === priceKeyPipe({ system: "cold", diameterMm: 16 }));
    expect(pipes).toHaveLength(1);
    expect(pipes[0]).toMatchObject({ qty: 12.5, unit: "m" });
    expect(lines.map((l) => l.key)).toEqual([priceKeyPipe({ system: "cold", diameterMm: 16 }), priceKeySymbol({ type: "elbow", system: "cold" }), priceKeyItem({ id: "a" })]);
  });
  it("wartość = ilość × cena, suma i liczba pozycji bez ceny", () => {
    const prices = { [priceKeyPipe({ system: "cold", diameterMm: 16 })]: 7.4, [priceKeySymbol({ type: "elbow", system: "cold" })]: 12 };
    const r = costLines(summary(), prices);
    expect(r.lines[0].cost).toBe(92.5);
    expect(r.lines[1].cost).toBe(36);
    expect(r.lines[2].cost).toBeUndefined();
    expect(r.total).toBe(128.5);
    expect(r.missing).toBe(1);
  });
  it("zapas na docinki podnosi tylko metry rur", () => {
    const r = costLines(summary(), {}, 10);
    expect(r.lines[0].qty).toBe(13.75);
    expect(r.lines[1].qty).toBe(3);
  });
  it("moneyText: grosze i złote (polski zapis grupuje od 5 cyfr)", () => {
    expect(moneyText(12345.5).replace(/\s/g, " ")).toBe("12 345,50 zł");
    expect(moneyText(1234.5)).toBe("1234,50 zł");
  });
});

describe("cleanPrices i wastePct (P1)", () => {
  it("odrzuca złe wartości, zaokrągla do groszy, limituje długość klucza", () => {
    expect(cleanPrices({ a: 1.005, b: 0, c: -3, d: "5", e: 2_000_000, ["x".repeat(161)]: 3 })).toEqual({ a: 1 });
    expect(cleanPrices(null)).toEqual({});
    expect(cleanPrices([1, 2])).toEqual({});
  });
  it("zapas w projekcie: 1–50 %, całe liczby; 0 i spoza zakresu — bez pola", () => {
    const base = { id: "p1", name: "Plan", image: { ref: "a".repeat(64), type: "image/png", size: 1, w: 10, h: 10 }, status: "draft", createdAt: 1, updatedAt: 1 };
    expect(cleanProject({ ...base, wastePct: 10.4 })?.wastePct).toBe(10);
    expect(cleanProject({ ...base, wastePct: 0 })).not.toHaveProperty("wastePct");
    expect(cleanProject({ ...base, wastePct: 80 })).not.toHaveProperty("wastePct");
  });
});
