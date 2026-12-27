import { describe, expect, it } from "vitest";
import { TRADE_PACKS } from "@/lib/study/trades/registry";
import { symbolTypesFor, SYMBOL_META, symbolSystem, systemsFor } from "./systems";

describe("instalacje i symbole według branży (E9)", () => {
  it("sam hydraulik widzi to, co dotąd", () => {
    expect(systemsFor(["hydraulik"])).toEqual(["cold", "hot", "heating", "sewage", "other", "unknown"]);
    expect(symbolTypesFor(["hydraulik"])).toEqual(["outlet", "valve", "manifold", "elbow", "tee", "riser", "other"]);
  });

  it("branża planu jest pierwsza, wspólne na końcu", () => {
    expect(systemsFor(["elektryk"])).toEqual(["power", "data", "other", "unknown"]);
    expect(systemsFor(["elektryk", "hydraulik"])).toEqual(["power", "data", "cold", "hot", "heating", "sewage", "other", "unknown"]);
    expect(symbolTypesFor(["elektryk"])[0]).toBe("socket");
  });

  it("rodzaj, który już jest na planie, zostaje na liście", () => {
    expect(systemsFor(["hydraulik"], "power")[0]).toBe("power");
    expect(symbolTypesFor(["elektryk"], "valve")[0]).toBe("valve");
  });

  it("osprzęt nazywa się jak w katalogu elektryka, żeby braki i zużycie się zgadzały", () => {
    const catalog = (TRADE_PACKS.elektryk.material.pieceGroups ?? []).flatMap((g) => g.items);
    const own = ["Punkt oświetleniowy", "Rozdzielnica", "Ładowarka auta", "Inny"];
    const names = symbolTypesFor(["elektryk"]).map((t) => SYMBOL_META[t].label).filter((l) => !own.includes(l));
    expect(names.filter((n) => !catalog.includes(n))).toEqual([]);
  });

  it("instalacja symbolu elektrycznego wynika z rodzaju", () => {
    expect(symbolSystem({ type: "socketRj45" })).toBe("data");
    expect(symbolSystem({ type: "valve", system: "hot" })).toBe("hot");
  });
});
