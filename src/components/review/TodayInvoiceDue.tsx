import { cardVariant } from "@/components/ui/card";
import { useInvoicing } from "@/lib/study/invoicing";
import { cn } from "@/lib/utils";
import { lazy, Suspense, useMemo, useState } from "react";
import { CloudUpload, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InvoiceDialog } from "@/components/study/InvoiceDialog";
import { useStudyReady } from "@/lib/study/data";
import { useJobs } from "@/lib/study/jobsStore";
import { useSiteDirectory } from "@/lib/study/studyProjection";
import { invoicedJobs } from "@/lib/ksef/invoiceState";
import { jobsToInvoice } from "@/lib/study/toInvoice";
import { ksefTodo } from "@/lib/ksef/invoiceState";
import { useInvoices, useInvoiceStatuses } from "@/lib/ksef/invoicesStore";
import { pluralPl } from "@/lib/plural";

const InvoicesDialog = lazy(() => import("@/components/study/InvoicesDialog").then((m) => ({ default: m.InvoicesDialog })));

/** Karta faktur na Dziś: co wystawić (R3.3) i co jeszcze wgrać do KSeF (A5). */
export function TodayInvoiceDue() {
  const invoicing = useInvoicing();
  return (
    <>
      {invoicing && <InvoicesToIssue />}
      <InvoicesToUpload />
    </>
  );
}

/** A5 planu Pracy 2026-12-23: faktury z NIP nabywcy, wystawione od 1 stycznia 2027 i jeszcze niewgrane do KSeF. */
function InvoicesToUpload() {
  const records = useInvoices();
  const statuses = useInvoiceStatuses();
  const dir = useSiteDirectory();
  const [open, setOpen] = useState(false);
  const count = useMemo(() => ksefTodo(records, statuses).length, [records, statuses]);
  // Otwarte okno zostaje po wgraniu ostatniej faktury — inaczej zniknęłoby w trakcie wpisywania numeru.
  if (count === 0 && !open) return null;
  return (
    <section aria-label="Do wgrania do KSeF" className={cn(cardVariant(), "flex items-center justify-between gap-3 p-4")} data-testid="today-ksef-todo">
      <h2 className="flex min-w-0 items-center gap-1.5 font-display text-base">
        <CloudUpload className="size-4 shrink-0 text-primary-ink" aria-hidden />Do wgrania do KSeF: {count}
      </h2>
      <Button type="button" size="sm" variant="outline" className="shrink-0 coarse:h-11" onClick={() => setOpen(true)}>Pokaż faktury</Button>
      {open && <Suspense fallback={null}><InvoicesDialog open onOpenChange={setOpen} dir={dir} initialFilter="ksef" /></Suspense>}
    </section>
  );
}

/** R3.3: zlecenia „zrobione” bez faktury, z przyciskiem „Wystaw fakturę” (pozycje z wyceny przenosi okno faktury). */
function InvoicesToIssue() {
  const ready = useStudyReady();
  const jobs = useJobs();
  const invoices = useInvoices();
  const dir = useSiteDirectory();
  const [openId, setOpenId] = useState<string | null>(null);
  const due = useMemo(() => jobsToInvoice(jobs, invoicedJobs(invoices)), [jobs, invoices]);
  if (!ready || due.length === 0) return null;
  const open = openId ? due.find((d) => d.siteId === openId) : undefined;
  const site = open ? dir.find((s) => s.id === open.siteId) : undefined;
  return (
    <section aria-label="Do wystawienia" className={cn(cardVariant(), "p-4")} data-testid="today-invoice-due">
      <h2 className="mb-2 flex items-center gap-1.5 font-display text-base">
        <FileText className="size-4 text-primary-ink" aria-hidden />Do wystawienia
        <span className="ui-meta font-normal">{due.length} {pluralPl(due.length, ["zlecenie", "zlecenia", "zleceń"])} bez faktury</span>
      </h2>
      <ul className="space-y-1.5">
        {due.map(({ siteId }) => {
          const name = dir.find((s) => s.id === siteId)?.name ?? siteId;
          return (
            <li key={siteId} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">{name}</span>
              <Button type="button" size="sm" variant="outline" className="pressable shrink-0 coarse:h-11" onClick={() => setOpenId(siteId)}>Wystaw fakturę</Button>
            </li>
          );
        })}
      </ul>
      {open && site && <InvoiceDialog open onOpenChange={(o) => { if (!o) setOpenId(null); }} site={site} job={open.job} />}
    </section>
  );
}
