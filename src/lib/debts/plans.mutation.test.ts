import { describe, expect, it } from "vitest";
import type { DebtEntry, DebtKind } from "./model";
import { allocate, cleanPlan, overdueRates, planState, syncPlanNote, type DebtPlan } from "./plans";

// A4.7 (testy mutacyjne, 2026-12-02): przypadki dopisane po przeglądzie mutantów, które przeżyły w `plans.ts`
// (Stryker, `stryker.config.json`). Każdy blok mówi, której pomyłki w kodzie nie łapały wcześniejsze testy.

const plan = (over: Partial<DebtPlan> = {}): DebtPlan => ({ id: "p-1", entryId: "loan", count: 6, day: 10, first: "2026-01-10", created: 1, ...over });
const e = (id: string, kind: DebtKind, amount: number, at = "2026-01-01", over: Partial<DebtEntry> = {}): DebtEntry => ({ id, person: "Jan", kind, amount, at, note: "", created: 0, ...over });

describe("cleanPlan: granice pól (mutanty: < zamiast <=, && zamiast ||)", () => {
  const raw = { id: "p-1", entryId: "loan", count: 6, day: 10, first: "2026-01-10", created: 5 };

  it("poprawny plan wraca w całości, z nieznanymi polami w `extra`", () => {
    expect(cleanPlan({ ...raw, color: "red" })).toEqual({ ...raw, extra: { color: "red" } });
  });

  it("nie-obiekt i plan z nowszej wersji — null", () => {
    expect(cleanPlan(null)).toBeNull();
    expect(cleanPlan("p-1")).toBeNull();
    expect(cleanPlan({ ...raw, v: 99 })).toBeNull();
  });

  it("id i entryId: niepuste napisy do 64 znaków", () => {
    expect(cleanPlan({ ...raw, id: "x".repeat(64) })?.id).toHaveLength(64);
    expect(cleanPlan({ ...raw, id: "x".repeat(65) })).toBeNull();
    expect(cleanPlan({ ...raw, id: "" })).toBeNull();
    expect(cleanPlan({ ...raw, id: 7 })).toBeNull();
    expect(cleanPlan({ ...raw, entryId: "x".repeat(64) })?.entryId).toHaveLength(64);
    expect(cleanPlan({ ...raw, entryId: "x".repeat(65) })).toBeNull();
    expect(cleanPlan({ ...raw, entryId: "" })).toBeNull();
    expect(cleanPlan({ ...raw, entryId: 7 })).toBeNull();
  });

  it("liczba rat 2–60, dzień 1–31 — obie granice włącznie", () => {
    expect(cleanPlan({ ...raw, count: 2 })?.count).toBe(2);
    expect(cleanPlan({ ...raw, count: 60 })?.count).toBe(60);
    expect(cleanPlan({ ...raw, count: 1 })).toBeNull();
    expect(cleanPlan({ ...raw, count: 61 })).toBeNull();
    expect(cleanPlan({ ...raw, day: 1 })?.day).toBe(1);
    expect(cleanPlan({ ...raw, day: 31 })?.day).toBe(31);
    expect(cleanPlan({ ...raw, day: 0 })).toBeNull();
    expect(cleanPlan({ ...raw, day: 32 })).toBeNull();
    expect(cleanPlan({ ...raw, day: 10.5 })).toBeNull();
  });

  it("termin 1. raty: format i prawdziwa data", () => {
    expect(cleanPlan({ ...raw, first: 20260110 })).toBeNull();
    expect(cleanPlan({ ...raw, first: "10.01.2026" })).toBeNull();
    expect(cleanPlan({ ...raw, first: "2026-13-45" })).toBeNull();
  });

  it("created: tylko skończona liczba, inaczej 0", () => {
    expect(cleanPlan(raw)?.created).toBe(5);
    expect(cleanPlan({ ...raw, created: Infinity })?.created).toBe(0);
    expect(cleanPlan({ ...raw, created: "5" })?.created).toBe(0);
  });
});

describe("allocate: najstarszy dług pierwszy (mutanty sortowania i kolejki)", () => {
  it("spłata idzie na starszą pożyczkę, nawet gdy wpisy przyszły w innej kolejności", () => {
    const { covered } = allocate([e("new", "lent", 5000, "2026-02-01"), e("old", "lent", 5000, "2026-01-01"), e("pay", "repaid", 5000, "2026-03-01")], 1);
    expect(covered.get("old")).toBe(5000);
    expect(covered.get("new")).toBe(0);
  });

  it("ten sam dzień: rozstrzyga `created`, potem `id`", () => {
    const byCreated = allocate([e("b", "lent", 5000, "2026-01-01", { created: 2 }), e("a", "lent", 5000, "2026-01-01", { created: 1 }), e("pay", "repaid", 5000, "2026-01-02")], 1);
    expect(byCreated.covered.get("a")).toBe(5000);
    expect(byCreated.covered.get("b")).toBe(0);
    const byCreatedRev = allocate([e("a", "lent", 5000, "2026-01-01", { created: 2 }), e("b", "lent", 5000, "2026-01-01", { created: 1 }), e("pay", "repaid", 5000, "2026-01-02")], 1);
    expect(byCreatedRev.covered.get("b")).toBe(5000);
    const byId = allocate([e("b", "lent", 5000), e("a", "lent", 5000), e("pay", "repaid", 5000, "2026-01-02")], 1);
    expect(byId.covered.get("a")).toBe(5000);
    expect(byId.covered.get("b")).toBe(0);
  });

  it("nadpłata pokrywa część nowej pożyczki, reszta zostaje otwarta na następną spłatę", () => {
    const { covered, credit } = allocate([e("pre", "repaid", 3000, "2026-01-01"), e("loan", "lent", 5000, "2026-01-02"), e("pay", "repaid", 4000, "2026-01-03")], 1);
    expect(covered.get("loan")).toBe(5000);
    expect(credit).toBe(2000);
  });

  it("dwie częściowe spłaty jednej pożyczki sumują się na niej", () => {
    const { covered, credit } = allocate([e("loan", "lent", 10000), e("p1", "repaid", 3000, "2026-01-02"), e("p2", "repaid", 3000, "2026-01-03")], 1);
    expect(covered.get("loan")).toBe(6000);
    expect(credit).toBe(0);
  });
});

describe("planState i overdueRates (mutanty: filtr osoby, ostatnia rata, sort, miesiąc)", () => {
  it("spłaty innej osoby nie zaliczają się na plan", () => {
    const st = planState(plan(), [e("loan", "lent", 60000), e("x", "repaid", 30000, "2026-01-02", { person: "Ola" })], "2026-01-05")!;
    expect(st.paid).toBe(0);
  });

  it("zaległa jest też ostatnia rata", () => {
    expect(planState(plan({ count: 2 }), [e("loan", "lent", 20000)], "2026-03-01")!.overdue).toBe(2);
  });

  it("wpis pożyczki szukany po id, nie pierwszy na liście", () => {
    const entries = [e("other", "lent", 100, "2026-01-01", { person: "Ola" }), e("loan", "lent", 60000)];
    expect(overdueRates([plan()], entries, "2026-01-15")[0].person).toBe("Jan");
  });

  it("dni opóźnienia przez luty (28 dni)", () => {
    expect(overdueRates([plan({ first: "2026-02-10" })], [e("loan", "lent", 60000)], "2026-03-05")[0].daysLate).toBe(23);
  });

  it("od najdłużej zaległej", () => {
    const plans = [plan({ id: "late-1", entryId: "a", day: 12, first: "2026-01-12" }), plan({ id: "late-9", entryId: "b", day: 4, first: "2026-01-04" })];
    const entries = [e("a", "lent", 60000), e("b", "lent", 60000, "2026-01-01", { person: "Ola" })];
    expect(overdueRates(plans, entries, "2026-01-13").map((r) => [r.planId, r.daysLate])).toEqual([["late-9", 9], ["late-1", 1]]);
  });
});

describe("syncPlanNote (mutanty: zakończony plan, brak terminu, ten sam dzień)", () => {
  const at = (day: string, h = 9) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00`).getTime();
  const loan = e("loan", "lent", 60000);

  it("zakończony plan zdejmuje termin; już zdjęty — bez łatki", () => {
    const done = planState(plan(), [loan, e("pay", "repaid", 60000, "2026-01-02")])!;
    expect(syncPlanNote(plan(), done, { reminder: at("2026-03-10"), reminderRepeat: "monthly" })).toEqual({ reminder: null });
    expect(syncPlanNote(plan(), done, { reminder: null, reminderRepeat: "monthly" })).toBeNull();
  });

  it("notatka bez terminu zostaje bez terminu", () => {
    const st = planState(plan(), [loan, e("pay", "repaid", 10000, "2026-01-02")])!;
    expect(syncPlanNote(plan(), st, { reminder: null, reminderRepeat: "monthly" })).toBeNull();
  });

  it("termin już w dniu następnej raty — bez łatki", () => {
    const st = planState(plan(), [loan, e("pay", "repaid", 10000, "2026-01-02")])!;
    expect(syncPlanNote(plan(), st, { reminder: at("2026-02-10", 8), reminderRepeat: "monthly" })).toBeNull();
  });
});
