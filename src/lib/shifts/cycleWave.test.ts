import { describe, expect, it, vi, afterEach } from "vitest";
import { setCycleWave, getCycleWave, waveDelays } from "./cycleWave";
import { addDaysToKey } from "@/lib/week";

afterEach(() => vi.useRealTimers());

const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDaysToKey(from, i));

describe("fala pieczątek po cyklu (5.6, 3.9)", () => {
  it("kolejne dni dostają kolejne indeksy, a fala gaśnie po chwili", () => {
    vi.useFakeTimers();
    setCycleWave(["2026-10-05", "2026-10-06", "2026-10-07"]);
    expect(getCycleWave().get("2026-10-06")).toBe(1);
    expect(getCycleWave().get("2026-10-07")).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(getCycleWave().size).toBe(0);
  });

  it("opóźnienia rosną od pierwszego widocznego dnia i z pieczątką (150 ms) mieszczą się w 320 ms", () => {
    const year = new Map(range("2026-01-01", 365).map((k, i) => [k, i]));
    const delays = [...waveDelays(range("2026-10-01", 31), year).values()];
    expect(delays[0]).toBe(0);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(delays.at(-1)! + 150).toBe(320);
  });

  it("jeden dzień rusza od razu, a dni spoza fali nie mają opóźnienia", () => {
    const wave = new Map([["2026-10-05", 0]]);
    expect([...waveDelays(["2026-10-04", "2026-10-05"], wave)]).toEqual([["2026-10-05", 0]]);
  });
});
