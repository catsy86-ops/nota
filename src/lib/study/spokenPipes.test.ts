import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mergePipes, parseSpokenPipes } from "./spokenPipes";

describe("rury z dyktowania (B2.7)", () => {
  it("słowa i cyfry, metry ze słowem albo ostatnia liczba, pół metra, ułamek", () => {
    expect(parseSpokenPipes("pex 16 dwadzieścia cztery metry, rura 20 dwanaście i pół metra")).toEqual([
      { name: "Pex 16", cm: 2400 }, { name: "Rura 20", cm: 1250 },
    ]);
    expect(parseSpokenPipes("110 trzy metry")).toEqual([{ name: "Rura 110", cm: 300 }]);
    expect(parseSpokenPipes("pex 16 24,5")).toEqual([{ name: "Pex 16", cm: 2450 }]);
    expect(parseSpokenPipes("pvc 50 4 przecinek 2 metra")).toEqual([{ name: "Pvc 50", cm: 420 }]);
    expect(parseSpokenPipes("pex 16 5m oraz pex 16 3 metry")).toEqual([{ name: "Pex 16", cm: 800 }]);
  });

  it("znana pisownia z historii; bez metrów — nic", () => {
    expect(parseSpokenPipes("pex 16 10 metrów", ["Rura PEX 16×2"])).toEqual([{ name: "Rura PEX 16×2", cm: 1000 }]);
    expect(parseSpokenPipes("pex szesnaście")).toEqual([]);
    expect(parseSpokenPipes("")).toEqual([]);
  });

  it("scalanie z listą: suma po nazwie, pusty wiersz bierze pierwszą, limit pozycji", () => {
    expect(mergePipes([{ name: "", cm: 0 }, { name: "Pex 16", cm: 100 }], [{ name: "Pex 20", cm: 50 }, { name: "pex 16", cm: 200 }])).toEqual([
      { name: "Pex 20", cm: 50 }, { name: "Pex 16", cm: 300 },
    ]);
  });

  it("dowolny tekst nie wywraca parsera, długości w zakresie (fuzz)", () => {
    fc.assert(fc.property(fc.string({ maxLength: 120 }), (s) => {
      for (const p of parseSpokenPipes(s)) expect(p.cm >= 1 && p.cm <= 100_000 && p.name.length > 0).toBe(true);
    }));
  });
});
