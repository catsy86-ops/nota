import { describe, expect, it } from "vitest";
import type { InvoiceStatus } from "@/lib/ksef/yInvoiceStatus";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { invoiceBalances, invoicedBySite, invoicedJobs, receivedBySite } from "@/lib/ksef/invoiceState";
import { billedInvoices, leftToInvoice, linesFromBilling, monthPayments, settlesJob } from "./billingInvoice";
import type { Job } from "./jobs";
import { billingStatement, type SiteBilling } from "./billing";
import { receivables } from "./receivables";
import { jobsToInvoice } from "./toInvoice";

const NOW = new Date(2026, 11, 23, 12).getTime();
const billing = (over: Partial<SiteBilling> = {}): SiteBilling => ({ modes: ["lump"], typeRates: {}, stageAmounts: {}, payments: [], lump: 1000, ...over }) as SiteBilling;
const inv = (id: string, zl: number, over: Partial<InvoiceRecord> & { mode?: "net" | "gross"; dueDate?: string } = {}): InvoiceRecord => ({
  id, number: `FV/${id}`, issuedAt: over.issuedAt ?? 1, siteId: "s", xml: "x", hash: "h", source: "source" in over ? over.source : "site",
  invoice: {
    number: `FV/${id}`, issueDate: "2026-12-01", saleDate: "2026-12-01", priceMode: over.mode ?? "gross",
    seller: { name: "Ja", nip: "", address1: "a" }, buyer: { name: "K", nip: "", address1: "b" },
    lines: [{ name: "Praca", unit: "usł.", qtyMilli: 1000, unitPrice: zl * 100, rate: 23 }],
    ...(over.dueDate ? { payment: { form: 6, dueDate: over.dueDate } } : {}),
  },
}) as InvoiceRecord;
const paid = (zl: number) => ({ payments: [{ id: "p", day: "2026-12-10", amount: zl * 100 }] }) as unknown as InvoiceStatus;
const statement = (b: SiteBilling, records: InvoiceRecord[], statuses: Map<string, InvoiceStatus> = new Map()) => {
  const invoiced = billedInvoices(records, statuses, "s");
  return { invoiced, st: billingStatement({ billing: b, minutes: 0, unsplit: 0, points: [], stages: [{ id: "e", name: "Podejścia", done: 5 }], typeLabel: (x) => x, invoiced }) };
};

describe("pozycje faktury z rozliczenia (KW1)", () => {
  it("pierwsza faktura bierze pozycje, następna tylko różnicę", () => {
    const b = billing({ stageAmounts: { e: 500 } });
    const { st } = statement(b, []);
    expect(linesFromBilling(st, undefined, 8).map((l) => [l.name, l.unitPrice, l.rate])).toEqual([["Roboty instalacyjne (ryczałt)", 100_000, 8], ["Etap: Podejścia", 50_000, 8]]);
    const next = statement(b, [inv("1", 1000)]);
    expect(leftToInvoice(next.st, next.invoiced)).toBe(500);
    expect(linesFromBilling(next.st, next.invoiced, 23).map((l) => l.unitPrice)).toEqual([50_000]);
    const all = statement(b, [inv("1", 1500)]);
    expect(linesFromBilling(all.st, all.invoiced, 23)).toEqual([]);
  });

  it("ceny netto: VAT dochodzi do rozliczenia, ale nie do kolejnej faktury", () => {
    const { st, invoiced } = statement(billing(), [inv("1", 1000, { mode: "net" })]);
    expect(st.lines.at(-1)).toEqual({ kind: "vat", label: "VAT", detail: "faktura FV/1", amount: 230 });
    expect(st.due).toBe(1230);
    expect(leftToInvoice(st, invoiced)).toBe(0);
  });
});

describe("ta sama kwota nie liczy się dwa razy (KW1)", () => {
  const records = [inv("1", 1000, { dueDate: "2026-12-15" })];

  it("Należności: jeden wiersz budowy z numerem i terminem; wpłata przy fakturze go pomniejsza", () => {
    const statuses = new Map([["1", paid(400)]]);
    const { st, invoiced } = statement(billing(), records, statuses);
    const r = receivables({ now: NOW, statements: new Map([["s", st]]), siteInvoices: new Map([["s", invoiced!.last]]), jobs: new Map(), invoices: records, received: invoicedBySite(records, statuses) });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ kind: "site", due: 600, paid: 400, invoiceNumber: "FV/1", dueDate: "2026-12-15", overdueDays: 8 });
    expect(receivedBySite(records, statuses).size).toBe(0);
  });

  it("faktura z rozliczenia nie zamyka zlecenia tej samej budowy", () => {
    const job = { status: "done", items: [{}], statusAt: 1 } as never;
    expect(jobsToInvoice(new Map([["s", job]]), invoicedJobs(records))).toHaveLength(1);
    expect(jobsToInvoice(new Map([["s", job]]), invoicedJobs([inv("2", 10, { source: undefined })]))).toHaveLength(0);
  });

  it("wpłaty z rozliczenia pokrywają faktury od najstarszej; zaliczka i status zlecenia ich nie ruszają", () => {
    const two = [inv("1", 1000, { dueDate: "2026-12-15" }), inv("2", 500, { issuedAt: 2 })];
    const bal = (i: number, site: number) => invoiceBalances(two, new Map(), { job: () => ({ status: "paid", doc: { depositPaid: 999 } }), sitePaid: () => site }, NOW).get(two[i].id)!;
    expect([bal(0, 0).due, bal(0, 0).overdueDays, bal(1, 0).due]).toEqual([100_000, 8, 50_000]);
    expect([bal(0, 1200).due, bal(0, 1200).overdueDays, bal(1, 1200).due]).toEqual([0, 0, 30_000]);
  });
});

describe("wpłata do faktury z rozliczenia (przegląd 2026-12-23)", () => {
  const job = { status: "done", statusAt: 1, items: [{ id: "a", kind: "labor", name: "Kran", qty: 1, unit: "kpl.", price: 500, order: 0 }] } as unknown as Job;

  it("nie domyka zlecenia tej samej budowy; faktura zlecenia domyka", () => {
    expect(settlesJob(inv("1", 3000), job, undefined, 3000)).toBe(false);
    expect(settlesJob(inv("2", 500, { source: undefined }), job, undefined, 500)).toBe(true);
    expect(settlesJob(inv("2", 500, { source: undefined }), job, undefined, 400)).toBe(false);
  });

  it("wchodzi do wpłat miesiąca obok wpłat z rozliczenia", () => {
    const { invoiced } = statement(billing(), [inv("1", 3000)], new Map([["1", paid(3000)]]));
    const own = [{ id: "x", day: "2026-12-01", amount: 200 }, { id: "y", day: "2026-11-30", amount: 50 }];
    expect(monthPayments(own, invoiced, "2026-12")).toEqual([{ day: "2026-12-01", amount: 200 }, { day: "2026-12-10", amount: 3000 }]);
    expect(monthPayments(own, invoiced, "2026-11")).toEqual([{ day: "2026-11-30", amount: 50 }]);
  });
});
