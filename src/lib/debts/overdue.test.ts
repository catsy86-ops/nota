import { describe, expect, it } from "vitest";
import { balances, type DebtEntry, type DebtKind } from "./model";
import { daysOverdue, overdueByPerson, overdueFirst } from "./overdue";
import type { DebtPlan } from "./plans";

const TODAY = "2026-12-23";
let seq = 0;
const e = (person: string, kind: DebtKind, amount: number, at: string, over: Partial<DebtEntry> = {}): DebtEntry => ({ id: `e${++seq}`, person, kind, amount, at, note: "", created: seq, ...over });
const at9 = (day: string) => new Date(`${day}T09:00:00`).getTime();
const one = (entries: DebtEntry[], plans: DebtPlan[] = [], dues: Record<string, number | null> = {}) =>
  daysOverdue(balances(entries)[0], plans, (id) => dues[id] ?? null, TODAY);

describe("daysOverdue (DL2)", () => {
  it("termin zwrotu z notatki: miniony liczy dni, dzisiejszy i odłożony nie", () => {
    const entries = [e("Jan", "lent", 100, "2026-12-01", { dueNoteId: "n" })];
    expect(one(entries, [], { n: at9("2026-12-20") })).toBe(3);
    expect(one(entries, [], { n: at9(TODAY) })).toBe(0);
    expect(one(entries, [], { n: at9("2026-12-30") })).toBe(0);
  });

  it("spłacona pożyczka ze starym terminem nie zalega, gdy otwarta jest nowsza bez terminu", () => {
    const entries = [e("Jan", "lent", 100, "2026-10-01", { dueNoteId: "n" }), e("Jan", "repaid", 100, "2026-11-01"), e("Jan", "lent", 50, "2026-12-01")];
    expect(one(entries, [], { n: at9("2026-10-20") })).toBe(0);
  });

  it("nasz dług po terminie też się liczy", () => {
    expect(one([e("Ola", "borrowed", 100, "2026-12-01", { dueNoteId: "n" })], [], { n: at9("2026-12-13") })).toBe(10);
  });

  it("plan rat: najstarsza niezapłacona rata, niezależnie od terminu notatki", () => {
    const loan = e("Jan", "lent", 600, "2026-10-10", { dueNoteId: "n" });
    const plan: DebtPlan = { id: "p", entryId: loan.id, count: 6, day: 10, first: "2026-10-10", created: 1 };
    expect(one([loan, e("Jan", "repaid", 200, "2026-11-10")], [plan], { n: at9("2027-01-10") })).toBe(13);
    expect(one([loan, e("Jan", "repaid", 300, "2026-12-10")], [plan], { n: at9("2027-01-10") })).toBe(0);
  });
});

it("overdueFirst stawia zaległych na górze, reszta w swojej kolejności", () => {
  const people = balances([e("Ala", "lent", 900, "2026-12-01"), e("Bob", "lent", 500, "2026-12-01"), e("Cyd", "lent", 100, "2026-12-01", { dueNoteId: "n" })]);
  const overdue = overdueByPerson(people, [], () => at9("2026-12-01"), TODAY);
  expect(overdueFirst(people, overdue).map((p) => p.name)).toEqual(["Cyd", "Ala", "Bob"]);
});
