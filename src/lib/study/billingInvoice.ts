import { computeInvoice, type InvoiceLine, type PriceMode, type VatRate } from "@/lib/ksef/invoice";
import type { Statuses } from "@/lib/ksef/invoiceState";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import type { BilledInvoices, BillingLine, BillingStatement, Payment } from "./billing";
import { jobDue, type Job, type JobInvoiced } from "./jobs";

/**
 * KW1 planu Pracy 2026-12-23: faktura z rozliczenia budowy (`InvoiceRecord.source === "site"`). To dokument do kwoty,
 * którą rozliczenie już liczy, a nie osobna należność — dlatego Należności i lista zleceń takie faktury pomijają,
 * a rozliczenie dostaje z nich tylko VAT doliczony do cen netto i wpłaty zapisane przy fakturze.
 */
export const isSiteInvoice = (r: Pick<InvoiceRecord, "source">): boolean => r.source === "site";

/** To, co faktury budowy wnoszą do jej rozliczenia; `undefined` = nie ma takich faktur. */
export function billedInvoices(records: readonly InvoiceRecord[], statuses: Statuses, siteId: string): BilledInvoices | undefined {
  const mine = records.filter((r) => r.siteId === siteId && isSiteInvoice(r)).sort((a, b) => a.issuedAt - b.issuedAt || a.id.localeCompare(b.id));
  if (mine.length === 0) return undefined;
  let base = 0;
  const vat: BilledInvoices["vat"] = [];
  for (const r of mine) {
    const t = computeInvoice(r.invoice);
    base += r.invoice.priceMode === "net" ? t.net : t.gross;
    if (r.invoice.priceMode === "net" && t.vat !== 0) vat.push({ number: r.number, amount: t.vat / 100 });
  }
  const main = [...mine].reverse().find((r) => !r.invoice.correction) ?? mine[mine.length - 1];
  return {
    base: base / 100,
    vat,
    payments: mine.flatMap((r) => (statuses.get(r.id)?.payments ?? []).map((p) => ({ id: `${r.id}:${p.id}`, day: p.day, amount: p.amount / 100, note: `faktura ${r.number}` }))),
    last: { number: main.number, priceMode: main.invoice.priceMode, ...(main.invoice.payment?.dueDate ? { dueDate: main.invoice.payment.dueDate } : {}) },
  };
}

/** Wpłaty budowy z miesiąca „RRRR-MM”: z rozliczenia i zapisane przy fakturach z rozliczenia. */
export function monthPayments(payments: readonly Pick<Payment, "day" | "amount">[], billed: BilledInvoices | undefined, monthKey: string): { day: string; amount: number }[] {
  return [...payments, ...(billed?.payments ?? [])].filter((p) => p.day.startsWith(`${monthKey}-`)).map(({ day, amount }) => ({ day, amount }));
}

/**
 * Czy wpłata `zl` do tej faktury domyka też zlecenie budowy. Druga niezapłacona faktura albo reszta z wyceny zostawia je
 * otwarte (audyt P21), a faktura z rozliczenia budowy w ogóle go nie dotyczy.
 */
export const settlesJob = (r: Pick<InvoiceRecord, "source">, job: Job | undefined, invoiced: JobInvoiced | undefined, zl: number): boolean =>
  !isSiteInvoice(r) && job?.status === "done" && jobDue(job, invoiced) <= zl;

const lineName = (l: BillingLine): string => {
  switch (l.kind) {
    case "hours": return `Robocizna: ${l.detail}`;
    case "points": return `Montaż: ${l.label}, ${l.detail}`;
    case "stage": return `Etap: ${l.label}`;
    case "lump": return "Roboty instalacyjne (ryczałt)";
    default: return l.label;
  }
};

/** Kwota (zł) naliczona i jeszcze nie na fakturze; VAT doliczony przez faktury netto nie jest nową robotą. */
export function leftToInvoice(st: Pick<BillingStatement, "lines">, billed: Pick<BilledInvoices, "base"> | undefined): number {
  const gr = st.lines.reduce((s, l) => s + (l.kind === "vat" ? 0 : Math.round(l.amount * 100)), 0);
  return Math.max(0, gr - Math.round((billed?.base ?? 0) * 100)) / 100;
}

/**
 * Pozycje faktury z rozliczenia. Pierwsza faktura bierze pozycje po kolei. Kolejna ma jedną pozycję z różnicą: godziny
 * i punkty rosną między fakturami, więc nie da się wskazać, która ich część jest już na poprzedniej.
 */
export function linesFromBilling(st: Pick<BillingStatement, "lines">, billed: Pick<BilledInvoices, "base"> | undefined, rate: VatRate): InvoiceLine[] {
  const one = (name: string, zl: number): InvoiceLine => ({ name: name.slice(0, 200), unit: "usł.", qtyMilli: 1000, unitPrice: Math.round(zl * 100), rate });
  const left = leftToInvoice(st, billed);
  if (left <= 0) return [];
  if (billed && billed.base !== 0) return [one("Roboty instalacyjne: dalsza część rozliczenia", left)];
  return st.lines.filter((l) => l.kind !== "vat" && l.amount > 0).map((l) => one(lineName(l), l.amount));
}

/** Tryb cen kolejnej faktury: jak na poprzedniej. */
export const billingPriceMode = (billed: BilledInvoices | undefined): PriceMode => billed?.last.priceMode ?? "gross";
