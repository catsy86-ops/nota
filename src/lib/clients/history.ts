import { invoicedJobs } from "@/lib/ksef/invoiceState";
import type { Currency } from "@/lib/format/money";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { jobCurrency, jobPayable, signatureConfirmsWork, unpaidTotal, type Job, type JobInvoiced, type JobStatus } from "@/lib/study/jobs";
import type { TimelineInput } from "@/lib/study/jobTimeline";
import type { SiteInfo } from "@/lib/study/sites";

/**
 * Historia klienta na jego karcie (plan wycen i klientów, 2.3): budowy i zlecenia z kartoteki powiązania, faktury
 * budów, otwarte zgłoszenia serwisowe i gwarancja. Czyste funkcje nad danymi, które widok już ma (katalog budów,
 * zlecenia, faktury) — nic nowego nie jest zapisywane.
 */

interface ClientSiteRow {
  siteId: string;
  name: string;
  archived: boolean;
  /** Zlecenie własne tej budowy (fucha); brak = budowa szefa. */
  job?: { status: JobStatus; total: number; currency: Currency };
  /** R3.2: dane osi zlecenia (`jobTimeline`), tylko gdy jest zlecenie własne. */
  timeline?: TimelineInput;
  invoices: { id: string; number: string; issuedAt: number }[];
  /** Ostatni dzień gwarancji „RRRR-MM-DD”. */
  warranty?: string;
  /** Otwarte zgłoszenia serwisowe. */
  openService: number;
  /** Ostatnia aktywność (wpis, założenie karty) — do sortowania. */
  last: number;
}

interface ClientHistory {
  rows: ClientSiteRow[];
  /** Suma wycen zleceń zrobionych, a jeszcze niezapłaconych (jak „Niezapłacone” na liście zleceń). */
  unpaid: number;
  /** To samo dla zleceń w euro. */
  unpaidEur: number;
  invoiceCount: number;
  openService: number;
}

/** Budowy podane w `siteIds`, których nie ma już w katalogu (usunięte), są pomijane. */
export function clientHistory(
  siteIds: readonly string[],
  sites: readonly SiteInfo[],
  jobs: ReadonlyMap<string, Job>,
  invoices: readonly InvoiceRecord[],
  /** Pieniądze z faktur po budowie (KW2). */
  received?: ReadonlyMap<string, JobInvoiced>,
): ClientHistory {
  const byId = new Map(sites.map((s) => [s.id, s]));
  const rows: ClientSiteRow[] = [];
  const own = new Map<string, Job>();
  const invoiced = invoicedJobs(invoices);
  let invoiceCount = 0;
  let openService = 0;
  for (const id of new Set(siteIds)) {
    const site = byId.get(id);
    if (!site) continue;
    const job = jobs.get(id);
    const total = job ? jobPayable(job, received?.get(id)) : 0;
    if (job) own.set(id, job);
    const siteInvoices = invoices.filter((r) => r.siteId === id);
    const mine = siteInvoices.map((r) => ({ id: r.id, number: r.number, issuedAt: r.issuedAt })).sort((a, b) => b.issuedAt - a.issuedAt);
    invoiceCount += mine.length;
    const open = (site.service ?? []).filter((c) => c.done === undefined).length;
    openService += open;
    rows.push({
      siteId: id,
      name: site.name,
      archived: site.archived !== undefined,
      ...(job ? {
        job: { status: job.status, total, currency: jobCurrency(job) },
        timeline: { job, signed: signatureConfirmsWork(job, site.signature), warranty: site.warranty, invoiced: invoiced.has(id), ...(jobCurrency(job) === "EUR" ? { invoicing: false } : {}) },
      } : {}),
      invoices: mine,
      ...(site.warranty ? { warranty: site.warranty } : {}),
      openService: open,
      last: Math.max(site.last ?? -Infinity, site.created),
    });
  }
  rows.sort((a, b) => Number(a.archived) - Number(b.archived) || b.last - a.last || a.name.localeCompare(b.name, "pl"));
  return { rows, unpaid: unpaidTotal(own, received), unpaidEur: unpaidTotal(own, received, "EUR"), invoiceCount, openService };
}
