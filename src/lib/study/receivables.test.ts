import { describe, expect, it } from "vitest";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import type { BillingStatement } from "./billing";
import { jobDue, unpaidTotal, type Job } from "./jobs";
import { receivables, REMIND_AFTER_DAYS } from "./receivables";

const unpaidOf = (jobs: Job[]) => unpaidTotal(new Map(jobs.map((j, i) => [String(i), j])));

const DAY = 86_400_000;
const NOW = new Date("2026-11-23T12:00:00").getTime();

const statement = (accrued: number, payments: { day: string; amount: number }[] = []): BillingStatement => {
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  return { lines: [], accrued, paid, due: accrued - paid, warnings: [], payments: payments.map((p, i) => ({ id: `p${i}`, ...p })) };
};
const job = (over: Partial<Job>): Job => ({
  status: "quote", statusAt: NOW, created: NOW,
  items: [{ id: "i", kind: "labor", name: "Robocizna", qty: 1, unit: "szt.", price: 1000, order: 0 }],
  ...over,
});
/** Faktura z jedną pozycją w cenach brutto — kwota w złotych. */
const invoice = (siteId: string, gross: number, issuedAt: number, dueDate?: string): InvoiceRecord => ({
  id: `inv-${siteId}`, siteId, number: `FV/1/${siteId}`, issuedAt,
  invoice: {
    number: `FV/1/${siteId}`, issueDate: "2026-11-19", saleDate: "2026-11-19",
    seller: { name: "Jan Kowalski", nip: "5260250274", address1: "ul. Lipowa 5" },
    buyer: { name: "Anna Nowak", nip: "", address1: "ul. Polna 2" },
    priceMode: "gross",
    lines: [{ name: "Usługa", unit: "szt.", qtyMilli: 1000, unitPrice: gross * 100, rate: 8 }],
    ...(dueDate ? { payment: { dueDate } } : {}),
  },
} as unknown as InvoiceRecord);

describe("receivables (R3.1, R3.4)", () => {
  it("budowa z saldem: czeka od ostatniej wpłaty, pasek zapłaconych procent", () => {
    const r = receivables({
      now: NOW, jobs: new Map(), invoices: [],
      statements: new Map([["s1", statement(5000, [{ day: "2026-11-03", amount: 2000 }])]]),
    });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ id: "site:s1", kind: "site", total: 5000, paid: 2000, due: 3000, paidPct: 40, days: 20 });
    expect(r.due).toBe(3000);
    expect(r.stale).toBe(1);
  });

  it("budowa rozliczona albo z nadpłatą — bez wiersza; bez wpłat czeka od założenia karty", () => {
    const r = receivables({
      now: NOW, jobs: new Map(), invoices: [],
      statements: new Map([["s1", statement(1000, [{ day: "2026-11-01", amount: 1000 }])], ["s2", statement(800)]]),
      siteCreated: (id) => (id === "s2" ? NOW - 3 * DAY : undefined),
    });
    expect(r.rows.map((x) => x.id)).toEqual(["site:s2"]);
    expect(r.rows[0].days).toBe(3);
    expect(r.stale).toBe(0);
  });

  it("zlecenie „zrobione”: jeden wiersz z numerem faktury — faktura nie jest liczona drugi raz", () => {
    const r = receivables({
      now: NOW, statements: new Map(),
      jobs: new Map([["k1", job({ status: "done", statusAt: NOW - 5 * DAY })]]),
      invoices: [invoice("k1", 1000, NOW - 4 * DAY, "2026-11-20")],
    });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ kind: "job", due: 1000, days: 5, invoiceNumber: "FV/1/k1", dueDate: "2026-11-20", overdueDays: 3 });
  });

  it("zlecenie zapłacone — nic; zaliczka pomniejsza kwotę i daje pasek", () => {
    const paid = receivables({ now: NOW, statements: new Map(), invoices: [], jobs: new Map([["k1", job({ status: "paid" })]]) });
    expect(paid.rows).toEqual([]);
    const deposit = receivables({
      now: NOW, statements: new Map(), invoices: [],
      jobs: new Map([["k1", job({ status: "done", doc: { depositPaid: 250 } as Job["doc"] })]]),
    });
    expect(deposit.rows[0]).toMatchObject({ total: 1000, paid: 250, due: 750, paidPct: 25 });
  });

  it("zlecenie „zapłacone” z niepełną wpłatą: wiersz z resztą, ta sama kwota co „Niezapłacone”", () => {
    const j = job({ status: "paid", statusAt: NOW - 2 * DAY, paidAmount: 700, doc: { depositPaid: 100 } as Job["doc"] });
    const r = receivables({ now: NOW, statements: new Map(), jobs: new Map([["k1", j]]), invoices: [invoice("k1", 1000, NOW - 4 * DAY)] });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ kind: "job", total: 1000, paid: 800, due: 200, days: 2, invoiceNumber: "FV/1/k1" });
    expect(r.due).toBe(unpaidOf([j]));
  });

  it("KW2: wpłaty do faktury pomniejszają zlecenie „zrobione” i fakturę, a „zapłacone” trzyma własną kwotę", () => {
    const received = new Map([["k1", { received: 300 }], ["k2", { received: 1000 }], ["k3", { received: 300 }], ["k4", { received: 250 }]]);
    const jobs = new Map([["k1", job({ status: "done" })], ["k2", job({ status: "done" })], ["k3", job({ status: "paid", paidAmount: 900 })]]);
    const r = receivables({ now: NOW, statements: new Map(), jobs, invoices: [invoice("k4", 1000, NOW)], received });
    expect(Object.fromEntries(r.rows.map((x) => [x.siteId, [x.paid, x.due]]))).toEqual({ k1: [300, 700], k3: [900, 100], k4: [250, 750] });
    expect(unpaidTotal(jobs, received)).toBe(800);
  });

  it("dzień po terminie to 1 dzień po terminie od północy (P15)", () => {
    const days = (h: number) => receivables({ now: new Date(2026, 10, 21, h).getTime(), statements: new Map(), jobs: new Map(), invoices: [invoice("k", 100, NOW - 9 * DAY, "2026-11-20")] }).rows[0].overdueDays;
    expect([days(0), days(9), days(23)]).toEqual([1, 1, 1]);
  });

  it("po korekcie faktury dług liczy się z faktury, a wpłata dopisana po „Zapłacone” domyka brak (P8, P10)", () => {
    const jobs = new Map([["k1", job({ status: "done" })], ["k2", job({ status: "paid", paidAmount: 900 })]]);
    const received = new Map([["k1", { gross: 700 }], ["k2", { received: 1000 }]]);
    const r = receivables({ now: NOW, statements: new Map(), jobs, invoices: [], received });
    expect(r.rows.map((x) => [x.siteId, x.total, x.due])).toEqual([["k1", 700, 700]]);
  });

  it("po korekcie liczy się też to, co dopisano do wyceny ponad zafakturowaną kwotę (przegląd 2026-12-23)", () => {
    const due = (quote: number, inv: { gross: number; billed: number }) =>
      jobDue(job({ status: "done", items: [{ id: "a", kind: "labor", name: "Kran", qty: 1, unit: "kpl.", price: quote, order: 0 }] }), inv);
    // Dopisane 500 zł, korekta nie zmieniła kwoty; potem to samo z korektą o 300 zł w dół.
    expect(due(1500, { gross: 1000, billed: 1000 })).toBe(1500);
    expect(due(1500, { gross: 700, billed: 1000 })).toBe(1200);
    // Sama korekta, wycena wyrównana do faktury i grosze z zaokrągleń niczego nie dokładają.
    expect(due(1000, { gross: 700, billed: 1000 })).toBe(700);
    expect(due(700, { gross: 700, billed: 1000 })).toBe(700);
    expect(due(1000.4, { gross: 700, billed: 1000 })).toBe(700);
    // Korekta w górę i wycena podniesiona tak samo.
    expect(due(1200, { gross: 1200, billed: 1200 })).toBe(1200);
  });

  it("faktura bez korekty na inną kwotę niż wycena: dług jest z faktury, a dopisana robota dochodzi (2.5)", () => {
    const due = (quote: number, gross: number) =>
      jobDue(job({ status: "done", items: [{ id: "a", kind: "labor", name: "Kran", qty: 1, unit: "kpl.", price: quote, order: 0 }] }), { gross, billed: gross });
    expect(due(1000, 1230)).toBe(1230);
    expect(due(1000, 999.6)).toBe(999.6);
    expect(due(1500, 1230)).toBe(1500);
  });

  it("faktura przed „zrobione” albo bez zlecenia — wiersz faktury", () => {
    const r = receivables({ now: NOW, statements: new Map(), jobs: new Map(), invoices: [invoice("k2", 600, NOW - 2 * DAY)] });
    expect(r.rows[0]).toMatchObject({ kind: "invoice", siteId: "k2", due: 600, days: 2, overdueDays: 0 });
  });

  it("kolejność: najdłużej czekające (albo najdłużej po terminie) wyżej, przy remisie większa kwota", () => {
    const r = receivables({
      now: NOW, jobs: new Map(), invoices: [],
      statements: new Map([
        ["a", statement(100, [{ day: "2026-11-13", amount: 50 }])],
        ["b", statement(900, [{ day: "2026-11-13", amount: 100 }])],
        ["c", statement(500, [{ day: "2026-10-24", amount: 100 }])],
      ]),
    });
    expect(r.rows.map((x) => x.siteId)).toEqual(["c", "b", "a"]);
    expect(r.stale).toBe(1);
    expect(REMIND_AFTER_DAYS).toBe(14);
  });
});
