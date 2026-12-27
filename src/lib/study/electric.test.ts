import { describe, expect, it } from "vitest";
import {
  AMPACITY, boardModules, BREAKERS, cableLength, conductivity, GROUPING, groupingFactor, HOME_POWER, homePower, LAY_METHODS, loadCurrent, maxLoop,
  pickBreaker, pickCable, voltageDrop,
} from "./electric";

describe("prąd obciążenia", () => {
  it("1-faz: I = P / (U·cos φ)", () => {
    // 2300 W / 230 V = 10 A
    expect(loadCurrent("1f", 2300)).toBeCloseTo(10, 9);
    // 2300 W / (230 V × 0,8) = 2300 / 184 = 12,5 A
    expect(loadCurrent("1f", 2300, 0.8)).toBeCloseTo(12.5, 9);
  });

  it("3-faz: I = P / (√3·U·cos φ)", () => {
    // 11 000 W / (1,7320508 × 400 V) = 11 000 / 692,8203 = 15,877 A
    expect(loadCurrent("3f", 11000)).toBeCloseTo(15.877, 3);
  });

  it("puste, zerowe i niemożliwe dane → null", () => {
    expect(loadCurrent("1f", null)).toBeNull();
    expect(loadCurrent("1f", 0)).toBeNull();
    expect(loadCurrent("1f", 2300, null)).toBeNull();
    expect(loadCurrent("1f", 2300, 0)).toBeNull();
    // Cos φ nie bywa większy od 1.
    expect(loadCurrent("1f", 2300, 1.2)).toBeNull();
  });
});

describe("spadek napięcia", () => {
  it("1-faz, miedź: ΔU = 2·ρ·l·I/S", () => {
    // 2 × 0,0225 × 20 m × 10 A / 2,5 mm² = 9 / 2,5 = 3,6 V; 3,6 / 230 = 1,5652%
    const drop = voltageDrop("1f", 10, 20, 2.5, "cu");
    expect(drop?.volts).toBeCloseTo(3.6, 9);
    expect(drop?.percent).toBeCloseTo(1.5652, 4);
  });

  it("3-faz, miedź: ΔU = √3·ρ·l·I/S", () => {
    // 1,7320508 × 0,0225 × 30 m × 16 A / 4 mm² = 18,70615 / 4 = 4,67654 V; / 400 = 1,16913%
    const drop = voltageDrop("3f", 16, 30, 4, "cu");
    expect(drop?.volts).toBeCloseTo(4.67654, 5);
    expect(drop?.percent).toBeCloseTo(1.16913, 5);
  });

  it("aluminium: 0,036 zamiast 0,0225, czyli 1,6 raza więcej", () => {
    // 2 × 0,036 × 20 × 10 / 2,5 = 14,4 / 2,5 = 5,76 V; 5,76 / 230 = 2,5043%
    const drop = voltageDrop("1f", 10, 20, 2.5, "al");
    expect(drop?.volts).toBeCloseTo(5.76, 9);
    expect(drop?.percent).toBeCloseTo(2.5043, 4);
  });

  it("zgadza się z tablicą spadków BS 7671 4D2B (żyła 70 °C) co do kilku procent, zawsze po ostrożnej stronie", () => {
    // 4D2B, 1-faz [mV/A/m]: 1,5 mm² — 29; 2,5 mm² — 18; 4 mm² — 11. U nas 2 × 22,5 / S = 30; 18; 11,25.
    for (const [area, table] of [[1.5, 29], [2.5, 18], [4, 11]]) {
      const mV = (voltageDrop("1f", 1, 1, area, "cu")?.volts ?? 0) * 1000;
      expect(mV).toBeGreaterThanOrEqual(table - 1e-9);
      expect(mV).toBeLessThan(table * 1.05);
    }
  });

  it("przewodność to odwrotność rezystywności", () => {
    // 1 / 0,0225 = 44,44; 1 / 0,036 = 27,78
    expect(conductivity("cu")).toBeCloseTo(44.44, 2);
    expect(conductivity("al")).toBeCloseTo(27.78, 2);
  });

  it("brak którejkolwiek liczby albo zero → null", () => {
    expect(voltageDrop("1f", null, 20, 2.5, "cu")).toBeNull();
    expect(voltageDrop("1f", 10, null, 2.5, "cu")).toBeNull();
    expect(voltageDrop("1f", 10, 0, 2.5, "cu")).toBeNull();
    expect(voltageDrop("1f", 10, 20, 0, "cu")).toBeNull();
  });
});

describe("wyłącznik i przekrój", () => {
  it("wyłącznik: najmniejszy z szeregu z In ≥ Ib", () => {
    expect(pickBreaker(10)).toBe(10);
    expect(pickBreaker(10.01)).toBe(13);
    expect(pickBreaker(15.877)).toBe(16);
    expect(pickBreaker(63)).toBe(63);
    expect(pickBreaker(63.1)).toBeNull();
  });

  it("dokładnie 16 A zostaje przy 16 A mimo zaokrągleń", () => {
    // 2944 W / (230 V × 0,8) = 2944 / 184 = 16 A; 230 × 0,8 w liczbach zmiennoprzecinkowych bywa niedokładne.
    expect(pickBreaker(loadCurrent("1f", 2944, 0.8) as number)).toBe(16);
    expect(pickBreaker(16.000000000000004)).toBe(16);
  });

  it("przekrój: pierwszy z Iz ≥ In dla ułożenia i liczby żył", () => {
    // In = 16 A, 2 żyły: C — 1,5 mm² (19,5 A); B2 — 1,5 mm² (16,5 A); A2 — 1,5 mm² ma 14 A, więc 2,5 mm² (18,5 A).
    expect(pickCable(16, "C", 2)).toEqual({ areaMm2: 1.5, iz: 19.5 });
    expect(pickCable(16, "B2", 2)).toEqual({ areaMm2: 1.5, iz: 16.5 });
    expect(pickCable(16, "A2", 2)).toEqual({ areaMm2: 2.5, iz: 18.5 });
    // In = 16 A, 3 żyły, B2: 1,5 mm² ma 15 A, więc 2,5 mm² (20 A).
    expect(pickCable(16, "B2", 3)).toEqual({ areaMm2: 2.5, iz: 20 });
  });

  it("nigdy poniżej 1,5 mm², a 63 A mieści się w tablicy dla każdego ułożenia", () => {
    expect(pickCable(6, "C", 2)?.areaMm2).toBe(1.5);
    // 63 A, 3 żyły: C — 16 mm² (76 A); B2 — 16 mm² ma 62 A, więc 25 mm² (80 A); A2 — 25 mm² (68 A).
    expect(pickCable(63, "C", 3)).toEqual({ areaMm2: 16, iz: 76 });
    expect(pickCable(63, "B2", 3)).toEqual({ areaMm2: 25, iz: 80 });
    expect(pickCable(63, "A2", 3)).toEqual({ areaMm2: 25, iz: 68 });
  });

  it("tablica jest spójna: większy przekrój, lepsze ułożenie i mniej żył dają większą obciążalność", () => {
    AMPACITY.forEach((row, i) => {
      for (const { id } of LAY_METHODS) {
        expect(row.iz[id][2]).toBeGreaterThan(row.iz[id][3]);
        if (i > 0) {
          expect(row.areaMm2).toBeGreaterThan(AMPACITY[i - 1].areaMm2);
          expect(row.iz[id][2]).toBeGreaterThan(AMPACITY[i - 1].iz[id][2]);
          expect(row.iz[id][3]).toBeGreaterThan(AMPACITY[i - 1].iz[id][3]);
        }
      }
      for (const n of [2, 3] as const) {
        expect(row.iz.C[n]).toBeGreaterThan(row.iz.B2[n]);
        expect(row.iz.B2[n]).toBeGreaterThan(row.iz.A2[n]);
      }
    });
    expect([...BREAKERS]).toEqual([...BREAKERS].sort((a, b) => a - b));
  });
});

describe("długość kabla z zapasem", () => {
  it("odcinki × ile razy, dwa końce na odcinek, potem procent", () => {
    // 12 × 3 + 8 × 2 = 52 m; 5 odcinków × 2 końce × 20 cm = 2 m; (52 + 2) × 1,1 = 59,4 m → 1 krążek
    expect(cableLength([{ lengthM: 12, times: 3 }, { lengthM: 8, times: 2 }], 20, 10)).toEqual({ totalM: 59.4, coils: 1 });
  });

  it("zaokrągla w górę: metry do 0,1 m, krążki do całych", () => {
    // 100 m bez zapasu → 100 m, 1 krążek
    expect(cableLength([{ lengthM: 100, times: 1 }], 0, 0)).toEqual({ totalM: 100, coils: 1 });
    // 100 m + 2 końce × 2 cm = 100,04 m → 100,1 m, 2 krążki
    expect(cableLength([{ lengthM: 100, times: 1 }], 2, 0)).toEqual({ totalM: 100.1, coils: 2 });
    // 40 m × 7 = 280 m → 3 krążki
    expect(cableLength([{ lengthM: 40, times: 7 }], 0, 0)).toEqual({ totalM: 280, coils: 3 });
  });

  it("brak odcinków, błędna liczba albo ułamek razy → null", () => {
    expect(cableLength([], 0, 0)).toBeNull();
    expect(cableLength([{ lengthM: null, times: 1 }], 0, 0)).toBeNull();
    expect(cableLength([{ lengthM: 12, times: 1.5 }], 0, 0)).toBeNull();
    expect(cableLength([{ lengthM: 12, times: 1 }, { lengthM: 5, times: null }], 0, 0)).toBeNull();
    expect(cableLength([{ lengthM: 12, times: 1 }], null, 0)).toBeNull();
    expect(cableLength([{ lengthM: 12, times: 1 }], 0, null)).toBeNull();
  });
});

describe("kilka obwodów razem", () => {
  it("trzy obwody w wiązce: 16 A wymaga 2,5 mm² zamiast 1,5 mm²", () => {
    // C, 2 żyły: 19,5 × 0,7 = 13,65 A < 16; 27 × 0,7 = 18,9 A
    expect(pickCable(16, "C", 2, groupingFactor(3, "bundle", "C")!)).toMatchObject({ areaMm2: 2.5 });
    expect(pickCable(16, "C", 2, groupingFactor(3, "bundle", "C")!)!.iz).toBeCloseTo(18.9, 9);
    expect(pickCable(16, "C", 2)).toEqual({ areaMm2: 1.5, iz: 19.5 });
  });
  it("warstwa tylko na ścianie, w rurze zawsze wiązka; zła liczba → null", () => {
    expect(groupingFactor(2, "layer", "C")).toBe(0.85);
    expect(groupingFactor(2, "layer", "B2")).toBe(0.8);
    for (const n of [null, 0, 1.5, 10]) expect(groupingFactor(n, "bundle", "C")).toBeNull();
    for (const { k } of Object.values(GROUPING)) k.forEach((v, i) => { if (i) expect(v).toBeLessThanOrEqual(k[i - 1]); });
  });
});

describe("największa pętla zwarcia", () => {
  it.each([["B", 16, 80, 2.87, 1.91], ["C", 16, 160, 1.43, 0.95], ["D", 16, 320, 0.71, 0.47], ["B", 10, 50, 4.6, 3.06]] as const)("%s%i: Ia %i A, %f Ω, z zapasem %f Ω — w dół", (curve, n, ia, ohm, cold) => {
    // np. B16: 230 / 80 = 2,875 → 2,87; × 2/3 = 1,9166 → 1,91
    expect(maxLoop(curve, n)).toEqual({ ia, ohm, cold });
  });
});

describe("moc mieszkania", () => {
  it("wiersz z tablicy i prąd 3-faz; brakujący wiersz bierze następny większy", () => {
    // 30 000 / (√3 × 400) = 43,3 A
    expect(homePower(1, "own")).toMatchObject({ row: 1, kva: 30 });
    expect(homePower(1, "own")!.amps).toBeCloseTo(43.3, 1);
    expect(homePower(1, "central")!.kva).toBe(12.5);
    expect(homePower(11, "gas")).toMatchObject({ row: 12, kva: 38 });
    for (const n of [null, 0, 2.5, 31]) expect(homePower(n, "own")).toBeNull();
  });
  it("więcej mieszkań to więcej mocy, ale mniej na mieszkanie", () => {
    HOME_POWER.slice(1).forEach((row, i) => [1, 2, 3].forEach((c) => {
      expect(row[c]).toBeGreaterThan(HOME_POWER[i][c]);
      expect(row[c] / row[0]).toBeLessThan(HOME_POWER[i][c] / HOME_POWER[i][0]);
    }));
  });
});

describe("moduły rozdzielnicy", () => {
  it("suma szerokości, zapas i rzędy w górę", () => {
    // 10 × 1 + 1 × 3 + 2 × 2 = 17; × 1,2 = 20,4 → 21 → 2 rzędy po 12
    expect(boardModules({ mcb1: 10, mcb3: 1, rcd2: 2 }, 20, 12)).toEqual({ used: 17, total: 21, rows: 2 });
    expect(boardModules({ mcb1: 10 }, 20, 12)).toEqual({ used: 10, total: 12, rows: 1 });
  });
  it("brak aparatów albo zła liczba → null", () => {
    expect(boardModules({}, 0, 12)).toBeNull();
    expect(boardModules({ mcb1: null }, 0, 12)).toBeNull();
    expect(boardModules({ mcb1: 1.5 }, 0, 12)).toBeNull();
    expect(boardModules({ mcb1: 1 }, null, 12)).toBeNull();
  });
});
