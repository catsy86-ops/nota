import { describe, expect, it } from "vitest";
import { nextAction, pointsMissingPhoto, type NextActionInput } from "./nextAction";
import { DEFAULT_STAGES } from "./stages";
import type { WaterPoint } from "./points";

const point = (id: string, podejscie?: number): WaterPoint => ({ id, room: "r", type: "umywalka", sides: ["z"], order: 0, steps: podejscie ? { podejscie } : {} });
const doneUntil = (id: string) => {
  const i = DEFAULT_STAGES.findIndex((s) => s.id === id);
  return DEFAULT_STAGES.map((s, k) => (k < i ? { ...s, done: 1 } : { ...s }));
};
const base: NextActionInput = { siteName: "Lipowa 5", hour: 7, entriesToday: 0, stages: DEFAULT_STAGES, points: [], pointsWithPhoto: new Set() };

describe("nextAction (P1.1)", () => {
  it("rano bez wejścia: Zacznij dzień na budowie", () => {
    expect(nextAction(base)).toMatchObject({ kind: "start-day", label: "Zacznij dzień na Lipowa 5" });
  });

  it("po wejściu albo z wpisem z dziś przed 15:00: Zrób zdjęcie", () => {
    expect(nextAction({ ...base, record: { at: 1 } }).kind).toBe("photo");
    expect(nextAction({ ...base, hour: 10, entriesToday: 2 }).kind).toBe("photo");
  });

  it("po 15:00 z wpisem albo po wyjściu: Zakończ dzień", () => {
    expect(nextAction({ ...base, hour: 15, entriesToday: 1, record: { at: 1 } }).kind).toBe("end-day");
    expect(nextAction({ ...base, hour: 9, record: { at: 1, leftAt: 2 } }).kind).toBe("end-day");
  });

  it("po 15:00 samo wejście bez wpisu też kończy dzień (1.8)", () => {
    expect(nextAction({ ...base, hour: 15, record: { at: 1 } }).kind).toBe("end-day");
  });

  it("po 15:00 bez wpisów i bez wejścia: nie kończy pustego dnia", () => {
    expect(nextAction({ ...base, hour: 17 }).kind).toBe("photo");
  });

  it("przed zakryciem: punkty po podejściu bez zdjęcia mają pierwszeństwo, z odmianą liczebnika", () => {
    const stages = doneUntil("zakrycie");
    const points = [point("a", 1), point("b", 1), point("c", 1), point("d")];
    const r = nextAction({ ...base, record: { at: 1 }, stages, points, pointsWithPhoto: new Set(["c"]) });
    expect(r).toMatchObject({ kind: "cover-photos", label: "2 punkty bez zdjęcia" });
    expect(nextAction({ ...base, stages, points: [point("a", 1)] }).label).toBe("1 punkt bez zdjęcia");
    expect(nextAction({ ...base, stages, points: Array.from({ length: 5 }, (_, i) => point(`p${i}`, 1)) }).label).toBe("5 punktów bez zdjęcia");
  });

  it("zdjęcia przed zakryciem tylko gdy zakrycie jest następne i nie po wyjściu", () => {
    const points = [point("a", 1)];
    expect(nextAction({ ...base, stages: doneUntil("proba"), points }).kind).toBe("start-day");
    expect(nextAction({ ...base, stages: doneUntil("zakrycie"), points, record: { at: 1, leftAt: 2 } }).kind).toBe("end-day");
  });

  it("pointsMissingPhoto liczy tylko punkty po podejściu", () => {
    expect(pointsMissingPhoto([point("a", 1), point("b"), point("c", 1)], new Set(["a"]))).toBe(1);
  });
});
