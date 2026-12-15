import { describe, expect, it } from "vitest";
import { workTomorrow, workTomorrowText } from "./tomorrowWork";
import type { Shortage } from "./shortages";
import type { ServiceCall } from "./service";

const NOW = new Date(2026, 11, 15, 20, 0).getTime(); // wtorek wieczór
const midnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime();
const shortage = (id: string, status: Shortage["status"], due?: number): Shortage => ({ id, text: `Rura ${id}`, qty: "", status, at: NOW - 1000, ...(due !== undefined ? { due } : {}) });
const call = (id: string, due?: string, done?: number): ServiceCall => ({ id, text: `Serwis ${id}`, at: NOW - 1000, ...(due ? { due } : {}), ...(done ? { done } : {}) });

describe("workTomorrow (D1: Praca w wierszu „Jutro”)", () => {
  it("liczy zamówione braki z dostawą jutro i otwarte wizyty z terminem jutro", () => {
    const cards = {
      a: { shortages: [shortage("1", "ordered", midnight(2026, 11, 16)), shortage("2", "ordered", midnight(2026, 11, 15)), shortage("3", "missing", midnight(2026, 11, 16))], service: [call("s1", "2026-12-16"), call("s2", "2026-12-16", NOW), call("s3", "2026-12-15")] },
      b: { shortages: [shortage("4", "ordered", midnight(2026, 11, 16))], service: [] },
    };
    expect(workTomorrow(cards, NOW)).toEqual({ deliveries: 2, services: 1 });
  });
  it("pomija zarchiwizowane budowy", () => {
    const cards = { a: { archived: NOW, shortages: [shortage("1", "ordered", midnight(2026, 11, 16))], service: [call("s1", "2026-12-16")] } };
    expect(workTomorrow(cards, NOW)).toEqual({ deliveries: 0, services: 0 });
  });
  it("jutro po końcu miesiąca i roku", () => {
    const nye = new Date(2026, 11, 31, 21, 0).getTime();
    const cards = { a: { shortages: [shortage("1", "ordered", midnight(2027, 0, 1))], service: [call("s1", "2027-01-01")] } };
    expect(workTomorrow(cards, nye)).toEqual({ deliveries: 1, services: 1 });
  });
  it("tekst: pojedyncze bez liczby, mnogie z odmianą, pusto bez niczego", () => {
    expect(workTomorrowText({ deliveries: 1, services: 1 })).toBe("dostawa · serwis");
    expect(workTomorrowText({ deliveries: 2, services: 5 })).toBe("2 dostawy · 5 serwisów");
    expect(workTomorrowText({ deliveries: 0, services: 0 })).toBe("");
  });
});
