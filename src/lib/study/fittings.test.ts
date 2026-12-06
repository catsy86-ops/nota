import { describe, expect, it } from "vitest";
import { cleanFittings, FITTINGS_MAX, fittingsLine, lastSiteMaterial, suggestFittingNames, sumFittings } from "./fittings";

describe("kształtki", () => {
  it("cleanFittings: śmieci odpadają, liczby całkowite, ta sama nazwa się sumuje", () => {
    expect(cleanFittings("x")).toEqual([]);
    expect(cleanFittings([
      { name: " Kolano  16 ", qty: 3.7 },
      { name: "kolano 16", qty: 2 },
      { name: "", qty: 4 },
      { name: "Trójnik 16", qty: 0 },
      { name: "Złączka 20", qty: 1 },
      { name: "Bez liczby" },
    ])).toEqual([{ name: "Kolano 16", qty: 5 }, { name: "Złączka 20", qty: 1 }]);
    expect(cleanFittings(Array.from({ length: 30 }, (_, i) => ({ name: `K${i}`, qty: 1 })))).toHaveLength(FITTINGS_MAX);
  });

  it("sumFittings: suma z wielu wpisów bez względu na pisownię, od największej", () => {
    expect(sumFittings([[{ name: "Kolano 16", qty: 4 }], undefined, [{ name: "KOLANO 16", qty: 2 }, { name: "Trójnik 16", qty: 9 }]])).toEqual([
      { name: "Trójnik 16", qty: 9 },
      { name: "Kolano 16", qty: 6 },
    ]);
  });

  it("fittingsLine i podpowiedzi: najpierw używane, bez już wpisanych", () => {
    expect(fittingsLine([{ name: "Kolano 16", qty: 4 }, { name: "Trójnik 16", qty: 2 }])).toBe("Kolano 16 × 4, Trójnik 16 × 2");
    const s = suggestFittingNames([[{ name: "Mufa 32", qty: 7 }, { name: "Kolano 16", qty: 1 }]], ["kolano 16"]);
    expect(s[0]).toBe("Mufa 32");
    expect(s).not.toContain("Kolano 16");
    expect(s).toContain("Trójnik 16");
  });
});

describe("lastSiteMaterial (W1.4)", () => {
  const e = (at: number, site: string, fittings?: { name: string; qty: number }[], pipes?: { name: string; cm: number }[], siteId?: string) => ({ at, site, siteId, fittings, pipes });

  it("bierze najnowszy wpis tej budowy z materiałem, pomija wpisy bez materiału i inne budowy", () => {
    const journal = [
      e(1, "Lipowa 5", [{ name: "Kolano 16", qty: 2 }]),
      e(3, "Lipowa 5", [{ name: "Trójnik 16", qty: 1 }], [{ name: "PEX 16", cm: 450 }]),
      e(4, "Lipowa 5"),
      e(5, "Polna 2", [{ name: "Złączka 20", qty: 9 }]),
    ];
    expect(lastSiteMaterial(journal, { name: "lipowa 5" })).toEqual({ fittings: [{ name: "Trójnik 16", qty: 1 }], pipes: [{ name: "PEX 16", cm: 450 }] });
  });

  it("dopasowuje po identyfikatorze budowy, gdy nazwa się zmieniła", () => {
    const journal = [e(2, "Stara nazwa", [{ name: "Kolano 20", qty: 1 }], undefined, "s1")];
    expect(lastSiteMaterial(journal, { name: "Nowa nazwa", id: "s1" })?.fittings).toEqual([{ name: "Kolano 20", qty: 1 }]);
  });

  it("bez materiału albo bez budowy — null; wynik to kopia", () => {
    expect(lastSiteMaterial([e(1, "Lipowa 5")], { name: "Lipowa 5" })).toBeNull();
    expect(lastSiteMaterial([e(1, "Lipowa 5", [{ name: "Kolano 16", qty: 1 }])], { name: "" })).toBeNull();
    const src = [{ name: "Kolano 16", qty: 1 }];
    const out = lastSiteMaterial([e(1, "Lipowa 5", src)], { name: "Lipowa 5" })!;
    out.fittings[0].qty = 5;
    expect(src[0].qty).toBe(1);
  });
});
