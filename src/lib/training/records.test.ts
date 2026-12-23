import { describe, expect, it } from "vitest";
import type { TrainingEntry, TrainingSet } from "./model";
import { dailyBest, exerciseRecords, newRecords } from "./records";

const entry = (day: string, sets: TrainingSet[], created = 1): TrainingEntry => ({ id: `${day}-${created}`, day, exerciseId: "x", sets, note: "", created });

describe("newRecords (CW2)", () => {
  const prev = [entry("2026-12-01", [{ reps: 8, kg: 20 }, { reps: 8, kg: 20 }])];

  it("pierwszy wpis i słabszy wpis nie biją rekordu", () => {
    expect(newRecords([], [{ reps: 10, kg: 100 }])).toEqual([]);
    expect(newRecords(prev, [{ reps: 8, kg: 15 }])).toEqual([]);
    expect(newRecords(prev, [{ reps: 8, kg: 20 }, { reps: 8, kg: 20 }])).toEqual([]);
  });

  it("cięższa seria: ciężar i maksimum, bez rekordu powtórzeń", () => {
    expect(newRecords(prev, [{ reps: 8, kg: 22.5 }])).toEqual(["22,5 kg", "szacowane maksimum 28,5 kg"]);
  });

  it("więcej powtórzeń z tym samym ciężarem; lżejszy ciężar też musi pobić cięższe serie", () => {
    expect(newRecords(prev, [{ reps: 15, kg: 20 }])).toEqual(["powtórzenia 15 × 20 kg"]);
    expect(newRecords(prev, [{ reps: 9, kg: 10 }])).toEqual(["powtórzenia 9 × 10 kg"]);
    expect(newRecords([...prev, entry("2026-12-02", [{ reps: 20, kg: 30 }])], [{ reps: 15, kg: 20 }])).toEqual([]);
  });

  it("objętość sesji", () => {
    expect(newRecords(prev, [{ reps: 8, kg: 20 }, { reps: 8, kg: 20 }, { reps: 6, kg: 20 }])).toEqual(["objętość 440 kg"]);
  });

  it("bez ciężaru: tylko powtórzenia; serie na czas nie są powtórzeniami", () => {
    expect(newRecords([entry("2026-12-01", [{ reps: 10 }])], [{ reps: 12 }])).toEqual(["powtórzenia 12 powt."]);
    expect(newRecords([entry("2026-12-01", [{ reps: 1, seconds: 30 }])], [{ reps: 1, seconds: 60 }])).toEqual([]);
  });
});

describe("exerciseRecords (CW2)", () => {
  it("rekord z dniem, w którym padł pierwszy raz", () => {
    const list = [entry("2026-12-05", [{ reps: 12, kg: 20 }, { reps: 12, kg: 20 }]), entry("2026-12-01", [{ reps: 5, kg: 24 }]), entry("2026-12-09", [{ reps: 5, kg: 24 }])];
    expect(exerciseRecords(list)).toEqual([
      { label: "Ciężar", value: "24 kg", day: "2026-12-01" },
      { label: "Szacowane maksimum", value: "28 kg", day: "2026-12-01" },
      { label: "Powtórzenia", value: "12 × 20 kg", day: "2026-12-05" },
      { label: "Objętość sesji", value: "480 kg", day: "2026-12-05" },
    ]);
  });
  it("same serie na czas — bez rekordów", () => {
    expect(exerciseRecords([entry("2026-12-01", [{ reps: 1, seconds: 60 }])])).toEqual([]);
  });
});

describe("dailyBest (CW1)", () => {
  it("jeden punkt na dzień, od najstarszego; dzień bez wartości odpada", () => {
    const list = [entry("2026-12-05", [{ reps: 15, kg: 30 }]), entry("2026-12-01", [{ reps: 10, kg: 20 }], 1), entry("2026-12-01", [{ reps: 5, kg: 24 }], 2), entry("2026-12-03", [{ reps: 10 }])];
    expect(dailyBest(list, "kg")).toEqual([{ day: "2026-12-01", kg: 24 }, { day: "2026-12-05", kg: 30 }]);
    // Powyżej 12 powtórzeń wzór zawyża, więc 5.12 nie ma maksimum.
    expect(dailyBest(list, "max")).toEqual([{ day: "2026-12-01", kg: 28 }]);
  });
});
