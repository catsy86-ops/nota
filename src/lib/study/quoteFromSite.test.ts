import { describe, expect, it } from "vitest";
import { itemsFromExtraWorks, itemsFromPoints, itemsFromUsage, worksOutsideQuote } from "./quoteFromSite";

const points = (...types: string[]) => types.map((type) => ({ type }));

describe("pozycje z punktów (4.4)", () => {
  it("jedna pozycja na typ: liczba punktów × stawka typu, a bez stawki typu — stawka domyślna", () => {
    const p = itemsFromPoints(points("umywalka", "umywalka", "wc-stelaz", "prysznic"), { pointRate: 100, typeRates: { umywalka: 150 } }, []);
    expect(p.items).toEqual([
      { kind: "labor", name: "Umywalka — punkt", qty: 2, unit: "pkt", price: 150 },
      { kind: "labor", name: "WC (stelaż) — punkt", qty: 1, unit: "pkt", price: 100 },
      { kind: "labor", name: "Prysznic — punkt", qty: 1, unit: "pkt", price: 100 },
    ]);
    expect(p.noPrice).toEqual([]);
  });

  it("typ bez żadnej stawki trafia do „bez stawki”, a nieznany typ liczy się jako „Inny”", () => {
    const p = itemsFromPoints(points("umywalka", "kocioł-nieznany"), { typeRates: { umywalka: 80 } }, []);
    expect(p.items.map((i) => i.name)).toEqual(["Umywalka — punkt"]);
    expect(p.noPrice).toEqual(["Inny"]);
  });

  it("nie dodaje drugi raz tego, co już jest w wycenie (bez ogonków i wielkości liter)", () => {
    const p = itemsFromPoints(points("zlew", "wanna"), { pointRate: 90, typeRates: {} }, [{ name: "ZLEW — punkt" }]);
    expect(p.items.map((i) => i.name)).toEqual(["Wanna — punkt"]);
    expect(p.existing).toEqual(["Zlew — punkt"]);
  });

  it("brak punktów daje pustą propozycję", () => {
    expect(itemsFromPoints([], { pointRate: 100, typeRates: {} }, [])).toEqual({ items: [], noPrice: [], existing: [] });
  });
});

describe("pozycje ze zużytego materiału (4.4)", () => {
  const usage = {
    total: [{ name: "Kolano 16", qty: 12 }, { name: "Trójnik 16", qty: 3 }, { name: "Dziwna kształtka", qty: 1 }],
    totalPipes: [{ name: "Rura PEX 16×2", cm: 1250 }, { name: "Rura bez ceny", cm: 300 }],
  };
  const prices = { "kolano 16": 4.5, "trojnik 16": 6, "rura pex 16×2": 3.2 };

  it("kształtki w sztukach, rury w metrach, każda z ceną z cennika", () => {
    const p = itemsFromUsage(usage, prices, []);
    expect(p.items).toEqual([
      { kind: "material", name: "Kolano 16", qty: 12, unit: "szt.", price: 4.5 },
      { kind: "material", name: "Trójnik 16", qty: 3, unit: "szt.", price: 6 },
      { kind: "material", name: "Rura PEX 16×2", qty: 12.5, unit: "m", price: 3.2 },
    ]);
    expect(p.noPrice).toEqual(["Dziwna kształtka", "Rura bez ceny"]);
  });

  it("pomija pozycje już obecne w wycenie, a pusty cennik nic nie dodaje", () => {
    const p = itemsFromUsage(usage, prices, [{ name: "kolano  16" }]);
    expect(p.items.map((i) => i.name)).toEqual(["Trójnik 16", "Rura PEX 16×2"]);
    expect(p.existing).toEqual(["Kolano 16"]);
    expect(itemsFromUsage(usage, {}, []).items).toEqual([]);
  });

  it("bardzo mała długość rury (1 cm) mieści się w ilości, a zerowa nie", () => {
    expect(itemsFromUsage({ total: [], totalPipes: [{ name: "Rura", cm: 1 }] }, { rura: 2 }, []).items[0]).toMatchObject({ qty: 0.01, unit: "m" });
    expect(itemsFromUsage({ total: [], totalPipes: [{ name: "Rura", cm: 0 }] }, { rura: 2 }, []).noPrice).toEqual(["Rura"]);
  });
});

describe("pozycje z robót dodatkowych (P2.1)", () => {
  it("zaakceptowane z kwotą → 1 kpl. robocizny; bez kwoty → „bez kwoty”; niezaakceptowane pominięte", () => {
    const p = itemsFromExtraWorks([
      { label: "Przesunięcie stelaża", amount: 350, accepted: 1 },
      { label: "Dodatkowy zawór", accepted: 2 },
      { label: "Nowy pion", amount: 900 },
    ], []);
    expect(p.items).toEqual([{ kind: "labor", name: "Roboty dodatkowe: Przesunięcie stelaża", qty: 1, unit: "kpl.", price: 350 }]);
    expect(p.noPrice).toEqual(["Dodatkowy zawór"]);
  });

  it("nie dubluje pozycji już przeniesionej do wyceny", () => {
    const p = itemsFromExtraWorks([{ label: "Zawór", amount: 80, accepted: 1 }], [{ name: "roboty dodatkowe: zawor" }]);
    expect(p.items).toEqual([]);
    expect(p.existing).toEqual(["Roboty dodatkowe: Zawór"]);
  });
});

describe("roboty „wg stawki” w wycenie (B2.10)", () => {
  it("bez kwoty: 1 h × stawka budowy; bez stawki — dalej bez ceny", () => {
    const works = [{ label: "Przesunięcie pionu", accepted: 1 }];
    expect(itemsFromExtraWorks(works, [], 90).items).toEqual([{ kind: "labor", name: "Roboty dodatkowe: Przesunięcie pionu (wg stawki)", qty: 1, unit: "h", price: 90 }]);
    expect(itemsFromExtraWorks(works, []).noPrice).toEqual(["Przesunięcie pionu"]);
  });
});

describe("dwie roboty o tej samej nazwie (przegląd 29.12, P3)", () => {
  const works = [{ label: "Bruzda", amount: 80, accepted: 1 }, { label: "Bruzda", amount: 120, accepted: 2 }];
  it("druga nie ginie, gdy pierwsza jest już w wycenie", () => {
    const quote = [{ name: "Roboty dodatkowe: Bruzda", price: 120 }];
    expect(itemsFromExtraWorks(works, quote).items.map((i) => i.price)).toEqual([80]);
    expect(worksOutsideQuote(works, quote)).toEqual([works[0]]);
  });
  it("poprawiona cena dalej liczy się jako ta sama robota", () => {
    expect(worksOutsideQuote(works, [{ name: "Roboty dodatkowe: Bruzda", price: 90 }, { name: "Roboty dodatkowe: Bruzda", price: 120 }])).toEqual([]);
  });
});
