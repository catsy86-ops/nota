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
      a: { name: "A", shortages: [shortage("1", "ordered", midnight(2026, 11, 16)), shortage("2", "ordered", midnight(2026, 11, 15)), shortage("3", "missing", midnight(2026, 11, 16))], service: [call("s1", "2026-12-16"), call("s2", "2026-12-16", NOW), call("s3", "2026-12-15")] },
      b: { name: "B", shortages: [shortage("4", "ordered", midnight(2026, 11, 16))], service: [] },
    };
    expect(workTomorrow(cards, NOW)).toEqual({ deliveries: 2, services: 1, jobs: [] });
  });
  it("pomija zarchiwizowane budowy", () => {
    const cards = { a: { name: "A", archived: NOW, shortages: [shortage("1", "ordered", midnight(2026, 11, 16))], service: [call("s1", "2026-12-16")] } };
    expect(workTomorrow(cards, NOW)).toEqual({ deliveries: 0, services: 0, jobs: [] });
  });
  it("jutro po końcu miesiąca i roku", () => {
    const nye = new Date(2026, 11, 31, 21, 0).getTime();
    const cards = { a: { name: "A", shortages: [shortage("1", "ordered", midnight(2027, 0, 1))], service: [call("s1", "2027-01-01")] } };
    expect(workTomorrow(cards, nye)).toEqual({ deliveries: 1, services: 1, jobs: [] });
  });
  it("umówione zlecenia na jutro po godzinie; wycena, inny dzień i archiwum odpadają", () => {
    const cards = { a: { name: "Nowak" }, b: { name: "Kowal" }, c: { name: "Stary", archived: NOW }, d: { name: "Wycena" }, e: { name: "Dziś" } };
    const jobs = new Map([
      ["a", { status: "booked" as const, term: "2026-12-16T14:00" }], ["b", { status: "booked" as const, term: "2026-12-16T08:30" }],
      ["c", { status: "booked" as const, term: "2026-12-16T09:00" }], ["d", { status: "quote" as const, term: "2026-12-16T09:00" }],
      ["e", { status: "booked" as const, term: "2026-12-15T09:00" }], ["bez-karty", { status: "booked" as const, term: "2026-12-16T09:00" }],
    ]);
    const work = workTomorrow(cards, NOW, jobs);
    expect(workTomorrowText({ ...work, deliveries: 1 })).toBe("08:30 Kowal · 14:00 Nowak · dostawa");
  });
  it("tekst: pojedyncze bez liczby, mnogie z odmianą, pusto bez niczego", () => {
    expect(workTomorrowText({ deliveries: 1, services: 1, jobs: [] })).toBe("dostawa · serwis");
    expect(workTomorrowText({ deliveries: 2, services: 5, jobs: [] })).toBe("2 dostawy · 5 serwisów");
    expect(workTomorrowText({ deliveries: 0, services: 0, jobs: [] })).toBe("");
  });
});
