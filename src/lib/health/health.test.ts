import { beforeEach, describe, expect, it } from "vitest";
import { cleanHealth, mergeDays, recentSummary, HEALTH_DAYS_MAX } from "./model";
import { clearHealth, getHealth, saveHealthDays } from "./store";
import { backupKeyNames, isSensitiveKey } from "@/lib/storage/keys";
import { CWICZENIA } from "@/lib/storage/names";

describe("dane zdrowotne (C5.1)", () => {
  beforeEach(() => localStorage.clear());

  it("klucz jest wrażliwy i nie wchodzi do kopii", () => {
    getHealth();
    expect(isSensitiveKey(CWICZENIA.health)).toBe(true);
    expect(backupKeyNames()).not.toContain(CWICZENIA.health);
  });

  it("czyści wejście: zły dzień, wartości spoza zakresu, dzień bez żadnej wartości", () => {
    const s = cleanHealth({ days: [
      { day: "2026-11-01", steps: 8000.4, avgHr: 70 },
      { day: "11/02", steps: 5 },
      { day: "2026-99-99", steps: 5 },
      { day: "2026-11-03", steps: -1, avgHr: 10 },
      { day: "2026-11-04", steps: 1e9 },
      { day: "2026-11-05", avgHr: 300, steps: 100 },
    ] });
    expect(s?.days).toEqual([{ day: "2026-11-01", steps: 8000, avgHr: 70 }, { day: "2026-11-05", steps: 100 }]);
    expect(cleanHealth(null)).toBeNull();
    expect(cleanHealth({ days: "x" })).toBeNull();
  });

  it("scala dzień po dniu pole po polu, sortuje i przycina do 30 najnowszych", () => {
    expect(mergeDays([{ day: "2026-11-01", steps: 100 }], [{ day: "2026-11-01", avgHr: 60 }])).toEqual([{ day: "2026-11-01", steps: 100, avgHr: 60 }]);
    const merged = mergeDays([], Array.from({ length: 40 }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), steps: i + 1 })));
    expect(merged).toHaveLength(HEALTH_DAYS_MAX);
    expect(merged.at(-1)?.steps).toBe(40);
  });

  it("średnie z 7 dni liczy tylko dni z odczytem", () => {
    const state = { days: [
      { day: "2026-11-01", steps: 1000 }, // poza oknem
      { day: "2026-11-10", steps: 6000, avgHr: 70 },
      { day: "2026-11-12", steps: 8000 },
      { day: "2026-11-14", avgHr: 80 },
    ] };
    expect(recentSummary(state, "2026-11-14")).toEqual({ stepDays: 2, hrDays: 2, avgSteps: 7000, avgHr: 75 });
    expect(recentSummary({ days: [] }, "2026-11-14")).toEqual({ stepDays: 0, hrDays: 0, avgSteps: null, avgHr: null });
  });

  it("zapis i odczyt przez pamięć, „zapomnij” kasuje", () => {
    saveHealthDays([{ day: "2026-11-14", steps: 5000 }], 123);
    expect(getHealth()).toEqual({ days: [{ day: "2026-11-14", steps: 5000 }], syncedAt: 123 });
    clearHealth();
    expect(getHealth()).toEqual({ days: [] });
  });

  it("uszkodzona pamięć daje pusty stan, nie wyjątek", () => {
    localStorage.setItem(CWICZENIA.health, "{nie json");
    expect(getHealth()).toEqual({ days: [] });
  });
});
