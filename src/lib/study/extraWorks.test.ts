import { describe, expect, it } from "vitest";
import { billingStatement, type SiteBilling } from "./billing";
import { siteExtraWorks } from "./extraWorks";
import type { JournalEntry } from "./journalEntry";

const AT = new Date(2026, 11, 2, 10).getTime();
const bill: SiteBilling = { modes: ["lump"], typeRates: {}, stageAmounts: {}, payments: [], lump: 5000 };
const note = (id: string, over: Partial<JournalEntry>): JournalEntry =>
  ({ id, at: AT, kind: "note", topic: null, text: id, site: "Lipowa 5", siteId: "lipowa-5", checked: [], images: [], ...over });

describe("roboty dodatkowe w rozliczeniu (P2.1)", () => {
  it("siteExtraWorks: tylko roboty tej budowy, od najstarszej, pierwsza linia opisu", () => {
    const j = [note("b", { extraWork: true, text: "Zawór\nszczegóły", at: AT + 1 }), note("a", { extraWork: true, workAmount: 100 }), note("c", {}), note("d", { extraWork: true, siteId: "inna" })];
    expect(siteExtraWorks(j, "lipowa-5").map((x) => [x.id, x.label])).toEqual([["a", "a"], ["b", "Zawór"]]);
  });

  it("zaakceptowane z kwotą są pozycją rozliczenia; reszta to ostrzeżenia", () => {
    const extras = [
      { label: "Zawór pod zlewem", amount: 180, accepted: AT, via: "sign" as const },
      { label: "Przeróbka pionu", amount: 400 },
      { label: "Dodatkowy grzejnik", accepted: AT, via: "sms" as const },
    ];
    const st = billingStatement({ billing: bill, minutes: 0, unsplit: 0, points: [], stages: [], typeLabel: (x) => x, extras });
    expect(st.lines.map((l) => [l.kind, l.label, l.amount])).toEqual([["lump", "Ryczałt za budowę", 5000], ["extra", "Roboty dodatkowe: Zawór pod zlewem", 180]]);
    expect(st.lines[1].detail).toMatch(/^zaakceptowane 02\.12\.2026 \(podpis\)$/);
    expect(st.accrued).toBe(5180);
    expect(st.warnings).toEqual(["Roboty dodatkowe czekają na akceptację klienta: 1", "Zaakceptowane roboty dodatkowe „wg stawki” bez kwoty: 1"]);
  });
});
