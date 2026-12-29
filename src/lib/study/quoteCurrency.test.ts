import { beforeEach, describe, expect, it } from "vitest";
import { formatBoth, formatIn } from "@/lib/format/money";
import { yjsStore } from "@/lib/yjsStore";
import { billingStatement, monthSiteEarnings } from "./billing";
import { getSiteBilling } from "./billingStore";
import { extraWorkSms } from "./extraWorks";
import { cleanNoteMarks, workPrint, type JournalEntry } from "./journalEntry";
import { summaryParts } from "./jobPdf";
import { jobCurrency, signatureValidFor, unpaidTotal, type Job } from "./jobs";
import { jobsDump, getJobs, mergeJobsDump, saveQuoteItem, setJobMeta, setQuoteDoc } from "./jobsStore";
import { createMonthlySummary, exportMonthlySummaryCSV } from "./monthlySummary";
import { receiveDeposit, revertDeposit } from "./quoteDeposit";
import { cleanQuoteDoc } from "./quoteDoc";
import { quoteReview } from "./quoteReview";
import { cleanTemplate, templateFromJob } from "./quoteTemplates";
import { receivables } from "./receivables";
import { jobsToInvoice } from "./toInvoice";

const at = new Date(2026, 11, 10, 12).getTime();
const job = (price: number, doc?: Job["doc"], over: Partial<Job> = {}): Job => ({
  status: "done", statusAt: at, created: 1, items: [{ id: "a", kind: "labor", name: "x", qty: 1, unit: "usł.", price, order: 0 }], ...(doc ? { doc } : {}), ...over,
});
const EUR = { currency: "EUR" } as const;
const two = new Map([["pl", job(500)], ["de", job(1200, EUR)]]);

describe("waluta wyceny: zapis", () => {
  beforeEach(async () => {
    await yjsStore.resetForTests();
    setJobMeta("s1", { status: "quote" });
    saveQuoteItem("s1", { id: "q", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 1000, order: 0 });
  });
  const one = () => getJobs().get("s1")!;

  it("brak pola to złote, nieznana waluta odpada", () => {
    expect(jobCurrency(one())).toBe("PLN");
    expect(cleanQuoteDoc({ currency: "EUR" })).toEqual(EUR);
    expect(cleanQuoteDoc({ currency: "PLN" })).toBeNull();
    expect(cleanQuoteDoc({ currency: "CHF" })).toBeNull();
  });

  it("zmiana waluty zostawia kwoty i unieważnia podpis; powrót do złotych zdejmuje pole", () => {
    const sig = { at: Date.now() };
    setQuoteDoc("s1", EUR);
    expect(jobCurrency(one())).toBe("EUR");
    expect(one().items[0].price).toBe(1000);
    expect(signatureValidFor(one(), { at: sig.at - 1 })).toBe(false);
    setQuoteDoc("s1", { currency: undefined });
    expect(one().doc).not.toHaveProperty("currency");
  });

  it("zaliczka w euro nie wchodzi do rozliczeń budowy, które są w złotych", () => {
    setQuoteDoc("s1", { ...EUR, deposit: 300 });
    expect(receiveDeposit("s1", one(), "2026-12-29")).toBe(true);
    expect(one().doc?.depositPaid).toBe(300);
    expect(getSiteBilling("s1").payments).toEqual([]);
    revertDeposit("s1");
    expect(one().doc?.depositPaid).toBeUndefined();
  });

  it("kopia z euro nie zmienia waluty zlecenia, które już tu jest", () => {
    setQuoteDoc("s1", { ...EUR, notes: "Termin" });
    const dump = JSON.parse(JSON.stringify(jobsDump()));
    setQuoteDoc("s1", { currency: undefined, notes: undefined });
    mergeJobsDump(dump);
    expect(one().doc?.notes).toBe("Termin");
    expect(jobCurrency(one())).toBe("PLN");
  });
});

describe("waluta wyceny: sumy osobno", () => {
  it("niezapłacone, należności i przegląd wycen nie dodają euro do złotych", () => {
    expect([unpaidTotal(two), unpaidTotal(two, undefined, "EUR")]).toEqual([500, 1200]);
    const r = receivables({ now: at, jobs: two, invoices: [] });
    expect([r.due, r.dueEur]).toEqual([500, 1200]);
    expect(r.rows.map((x) => [x.siteId, x.due, x.currency])).toEqual([["de", 1200, "EUR"], ["pl", 500, undefined]]);
    const sent = [job(500, { sentAt: at }), job(1200, { ...EUR, sentAt: at })];
    expect(quoteReview(sent, "2026-12").sent).toEqual({ count: 2, total: 500, eur: 1200 });
  });

  it("zapis dwóch sum pomija zero", () => {
    expect(formatBoth(500, 0)).toBe("500 zł");
    expect(formatBoth(0, 1200.5)).toBe("1200,50 €");
    expect(formatBoth(500, 1200)).toBe("500 zł + 1200 €");
    expect(formatBoth(0, 0)).toBe("0 zł");
    expect(formatIn("EUR", 12500)).toBe("12\u00a0500 €");
  });

  it("zestawienie miesiąca: euro osobnym wierszem, poza sumą", () => {
    const csv = exportMonthlySummaryCSV(createMonthlySummary("2026-12", [{ label: "A", quantity: 1, total: 500 }, { label: "B", quantity: 1, total: 1200, currency: "EUR" }]));
    expect(csv).toContain("B;1;1200,00 EUR");
    expect(csv).toContain("Razem;Zarobek;;500,00");
  });

  it("zlecenie w euro nie trafia do „Do wystawienia”", () => {
    expect(jobsToInvoice(two, new Set()).map((x) => x.siteId)).toEqual(["pl"]);
  });
});

describe("waluta w dokumencie, szablonie i robotach dodatkowych", () => {
  it("podsumowanie PDF-u jest w euro", () => {
    expect(summaryParts(job(1200, EUR)).total.value).toBe("1200 €");
  });

  it("szablon pamięta walutę cen", () => {
    expect(templateFromJob(job(10, EUR), "Łazienka", "t", 5)?.currency).toBe("EUR");
    expect(cleanTemplate({ ...templateFromJob(job(10), "Łazienka", "t", 5) }, "t")).not.toHaveProperty("currency");
  });

  it("roboty dodatkowe w euro: waluta zostaje przy wpisie, zgoda jest ważna, rozliczenie w złotych ich nie liczy", () => {
    const e = { kind: "note", extraWork: true, text: "Zawór", workAmount: 80, workCurrency: "EUR", workAccepted: at, workAcceptVia: "sms", workPrint: workPrint({ text: "Zawór", workAmount: 80 }) } as Partial<JournalEntry>;
    expect(cleanNoteMarks(e)).toMatchObject({ workCurrency: "EUR", workAccepted: at });
    expect(cleanNoteMarks({ ...e, workAmount: undefined })).not.toHaveProperty("workCurrency");
    expect(extraWorkSms("Musterweg 5", { label: "Zawór", amount: 80, currency: "EUR" })).toContain("kwota 80 €");
    const extras = [{ label: "Zawór", amount: 80, currency: "EUR" as const, accepted: at }, { label: "Rura", amount: 50, accepted: at }];
    const billing = { modes: [], typeRates: {}, stageAmounts: {}, payments: [] };
    expect(billingStatement({ billing, rate: undefined, minutes: 0, unsplit: 0, points: [], stages: [], typeLabel: (t) => t, extras }).accrued).toBe(50);
    expect(monthSiteEarnings({ billing, points: [], stages: [], extras }, at - 1, at + 1).total).toBe(50);
  });
});
