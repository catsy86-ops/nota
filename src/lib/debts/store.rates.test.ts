import { beforeEach, describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { addDebt, addDebtPlan, attachPlanNote, getDebts, paidRateNote, payDebtRate, removeDebt, updateDebt } from "./store";

// O3 i O5 przeglądu 2026-12-29: raty na prawdziwym dokumencie, razem z notatką przypomnienia.
const note = (id: string, reminder: number) => ({
  id, title: "Zwrot", content: "", color: "default" as const, pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], reminder,
  priority: "none" as const, images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1,
});

function loanWithPlan(person: string, noteId: string) {
  const loan = addDebt({ person, kind: "lent", amount: 20_000, at: "2026-01-02" })!;
  yjsStore.upsertNote(note(noteId, new Date("2027-01-10T09:00:00").getTime()));
  updateDebt({ ...loan, dueNoteId: noteId });
  const plan = addDebtPlan({ entryId: loan.id, count: 2, day: 10, first: "2027-01-10" })!;
  attachPlanNote(noteId, plan);
  return plan;
}

describe("raty i przypomnienie", () => {
  beforeEach(() => { for (const e of getDebts()) removeDebt(e.id); });

  it("usunięcie spłaty domykającej plan przywraca termin raty", () => {
    const plan = loanWithPlan("Ania", "n-o3");
    expect(payDebtRate(plan.id)!.olderFirst).toBe(false);
    const last = payDebtRate(plan.id)!;
    expect(yjsStore.readPlainNote("n-o3")?.reminder).toBeNull();
    removeDebt(last.entry.id);
    expect(yjsStore.readPlainNote("n-o3")?.reminder).toBe(new Date("2027-02-10T09:00:00").getTime());
  });

  it("wpłata, która pokryła starszy dług, mówi o tym w dymku", () => {
    addDebt({ person: "Ola", kind: "lent", amount: 50_000, at: "2025-12-01" });
    const paid = payDebtRate(loanWithPlan("Ola", "n-o5").id)!;
    expect(paid.olderFirst).toBe(true);
    expect(paidRateNote(paid)).toContain("starszy dług");
  });
});
