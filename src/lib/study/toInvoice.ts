import type { InvoiceLine, VatRate } from "@/lib/ksef/invoice";
import { toGr } from "./billing";
import { itemClientPrice, type Job } from "./jobs";

/**
 * R3.3 planu Praca: zlecenia „zrobione” bez ważnej faktury (`invoiced` z `invoicedJobs`: anulowana w całości się nie liczy).
 * Najdłużej czekające pierwsze. Zlecenie bez pozycji wyceny nie ma czego
 * przenieść na fakturę, więc go pomijamy.
 */
export function jobsToInvoice(
  jobs: ReadonlyMap<string, Job>,
  invoiced: ReadonlySet<string>,
): { siteId: string; job: Job }[] {
  return [...jobs.entries()]
    .filter(([siteId, job]) => job.status === "done" && job.items.length > 0 && !invoiced.has(siteId))
    .map(([siteId, job]) => ({ siteId, job }))
    .sort((a, b) => a.job.statusAt - b.job.statusAt || a.siteId.localeCompare(b.siteId));
}

/**
 * Pozycje wyceny jako pozycje faktury: cena dla klienta (z marżą przy materiale), ilość w tysięcznych. Rabat z wyceny
 * (`doc.discount`) obniża ceny jednostkowe wszystkich pozycji o ten sam procent, bo faktura (`InvoiceLine`) nie ma osobnej
 * linii rabatu; cena jest zaokrąglana do grosza (`toGr`, bez błędu zapisu binarnego), więc suma faktury może różnić się
 * od kwoty z wyceny o grosze na pozycję.
 */
export function linesFromJob(job: Pick<Job, "items" | "margin" | "doc">, rate: VatRate): InvoiceLine[] {
  const factor = 1 - (job.doc?.discount ?? 0) / 100;
  return job.items.map((i) => ({
    name: i.name,
    unit: i.unit.trim() || (i.kind === "labor" ? "usł." : "szt."),
    qtyMilli: Math.round(Number((i.qty * 1000).toPrecision(15))),
    unitPrice: toGr(itemClientPrice(i, job.margin) * factor),
    rate,
  }));
}