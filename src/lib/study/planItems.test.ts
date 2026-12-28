import { describe, expect, it } from "vitest";
import { activePlanItems, cleanPlanItems, PLAN_KEEP, PLAN_MAX, planFull } from "./planItems";

const at = (d: number, h = 9) => new Date(2026, 9, d, h).getTime();

describe("plan na dziś (P-5)", () => {
  it("czyści pozycje: przycina tekst, odrzuca puste i zdublowane", () => {
    const raw = [
      { id: "a", text: "  Ułożyć   rury ", at: 1 },
      { id: "a", text: "duplikat", at: 2 },
      { id: "b", text: "   ", at: 3 },
      { id: "c", text: "x".repeat(200), at: 4 },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, text: `zadanie ${i}`, at: 10 + i })),
    ];
    const out = cleanPlanItems(raw);
    expect(out[0]).toEqual({ id: "a", text: "Ułożyć rury", at: 1 });
    // Limit 5 pilnuje dodawania, nie czyszczenia: zadania z dwóch telefonów naraz nie mogą zniknąć.
    expect(out.length).toBe(8);
    expect(out.find((i) => i.id === "c")?.text.length).toBe(80);
    expect(cleanPlanItems("nie-lista")).toEqual([]);
  });

  it("zrobione wczoraj znikają z widoku, niezrobione zostają na jutro", () => {
    const items = [
      { id: "wczoraj-zrobione", text: "A", at: at(19), doneAt: at(19, 15) },
      { id: "niezrobione", text: "B", at: at(19) },
      { id: "dzisiaj-zrobione", text: "C", at: at(20), doneAt: at(20, 10) },
    ];
    const today = activePlanItems(items, at(20, 12)).map((i) => i.id);
    expect(today).toEqual(["niezrobione", "dzisiaj-zrobione"]);
  });

  it("zrobione zadania nie zajmują miejsca w planie, choćby było ich dużo", () => {
    const done = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, text: `zrobione ${i}`, at: at(1 + i), doneAt: at(1 + i, 15) }));
    const open = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, text: `zadanie ${i}`, at: at(20, 8 + i) }));
    expect(planFull(done)).toBe(false);
    expect(planFull([...done, ...open(PLAN_MAX - 1)])).toBe(false);
    expect(planFull([...done, ...open(PLAN_MAX)])).toBe(true);
    expect(cleanPlanItems([...done, ...open(PLAN_MAX)])).toHaveLength(12 + PLAN_MAX);
  });

  it("ponad limit pamięci wypadają najdawniej zrobione, a niezrobione zostają", () => {
    const done = Array.from({ length: PLAN_KEEP }, (_, i) => ({ id: `d${i}`, text: "zrobione", at: i, doneAt: 1000 + i }));
    const open = [{ id: "stare", text: "Uszczelnić", at: 0 }, { id: "nowe", text: "Pomiar", at: 9_999 }];
    const out = cleanPlanItems([...open, ...done]);
    expect(out).toHaveLength(PLAN_KEEP);
    expect(out.map((i) => i.id)).toEqual(expect.arrayContaining(["stare", "nowe", `d${PLAN_KEEP - 1}`]));
    expect(out.some((i) => i.id === "d0" || i.id === "d1")).toBe(false);
  });
});
