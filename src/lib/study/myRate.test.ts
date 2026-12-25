import { describe, expect, it } from "vitest";
import { cleanRateInput, computeRate, EMPLOYER_CONTRIBUTIONS, minHourly } from "./myRate";
import { tradePack } from "./trades/registry";

describe("„Moja stawka”", () => {
  it("wzór policzony ręcznie: (45 × 1,2048 + 2000 ÷ 160) ÷ (120 ÷ 160)", () => {
    // 45 × 1,2048 = 54,216; 2000 ÷ 160 = 12,5; razem 66,716; ÷ 0,75 = 88,9546…
    expect(computeRate({ wage: 45, contributions: 20.48, costs: 2000, hours: 160, paidHours: 120 })).toEqual({
      withContributions: 54.22, costsPerHour: 12.5, rate: 88.95, missing: [],
    });
  });

  it("sam zarobek z GUS ze składkami zgadza się z planem: elektryk 54,3 zł, hydraulik 43,7 zł", () => {
    const cost = (id: "elektryk" | "hydraulik") => computeRate({ wage: tradePack(id).wages.hourly, contributions: EMPLOYER_CONTRIBUTIONS })!;
    expect(cost("elektryk").rate).toBeCloseTo(54.3, 1);
    expect(cost("hydraulik").rate).toBeCloseTo(43.7, 1);
    expect(cost("elektryk").missing).toEqual(["costs", "time"]);
  });

  it("bez zarobku nie ma wyniku, a brakujące pola są nazwane, nie zgadywane", () => {
    expect(computeRate({})).toBeNull();
    expect(computeRate({ wage: 0, costs: 100 })).toBeNull();
    // Koszty bez godzin nic nie mówią o godzinie.
    expect(computeRate({ wage: 40, costs: 2000 })).toMatchObject({ rate: 40, costsPerHour: 0, missing: ["costs", "time"] });
    // Wpisane zero to świadoma odpowiedź.
    expect(computeRate({ wage: 40, costs: 0, hours: 160, paidHours: 160 })).toMatchObject({ rate: 40, missing: [] });
  });

  it("zapis z urządzenia albo kopii: śmieci i liczby spoza zakresu odpadają", () => {
    expect(cleanRateInput(null)).toEqual({});
    expect(cleanRateInput({ wage: "45", contributions: 120, costs: -1, hours: 0, paidHours: 900, extra: 1 })).toEqual({});
    expect(cleanRateInput({ wage: 45, contributions: 0, costs: 0, hours: 168, paidHours: 120 })).toEqual({ wage: 45, contributions: 0, costs: 0, hours: 168, paidHours: 120 });
  });

  it("najniższa stawka: 2026 i 2027; dalszych lat aplikacja nie zna", () => {
    expect(minHourly("2026-12-31")).toBe(31.4);
    expect(minHourly("2027-01-01")).toBe(32.3);
    expect(minHourly("2028-01-01")).toBeUndefined();
  });
});
