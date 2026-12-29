import type { InvoiceLine, VatRate } from "@/lib/ksef/invoice";
import { itemInvoicePrice, jobCurrency, qtyMilli, type Job } from "./jobs";

/**
 * R3.3 planu Praca: zlecenia „zrobione” bez ważnej faktury (`invoiced` z `invoicedJobs`: anulowana w całości się nie liczy).
 * Najdłużej czekające pierwsze. Zlecenie bez pozycji wyceny nie ma czego
 * przenieść na fakturę, więc go pomijamy. Zlecenia w euro też: faktura z aplikacji jest tylko w złotych.
 */
export function jobsToInvoice(
  jobs: ReadonlyMap<string, Job>,
  invoiced: ReadonlySet<string>,
): { siteId: string; job: Job }[] {
  return [...jobs.entries()]
    .filter(([siteId, job]) => job.status === "done" && jobCurrency(job) === "PLN" && job.items.length > 0 && !invoiced.has(siteId))
    .map(([siteId, job]) => ({ siteId, job }))
    .sort((a, b) => a.job.statusAt - b.job.statusAt || a.siteId.localeCompare(b.siteId));
}

/**
 * Pozycje wyceny jako pozycje faktury: cena dla klienta (z marżą przy materiale), ilość w tysięcznych. Rabat z wyceny
 * (`doc.discount`) obniża ceny jednostkowe wszystkich pozycji o ten sam procent, bo faktura (`InvoiceLine`) nie ma osobnej
 * linii rabatu. Wycena z `doc.unitPrices` liczy się z tych samych cen, więc suma faktury równa się kwocie z wyceny;
 * przy starszej wycenie może różnić się o zaokrąglenie ceny razy ilość.
 */
export function linesFromJob(job: Pick<Job, "items" | "margin" | "doc">, rate: VatRate): InvoiceLine[] {
  return job.items.map((i) => ({
    name: i.name,
    unit: i.unit.trim() || (i.kind === "labor" ? "usł." : "szt."),
    qtyMilli: qtyMilli(i.qty),
    unitPrice: itemInvoicePrice(i, job),
    rate,
  }));
}