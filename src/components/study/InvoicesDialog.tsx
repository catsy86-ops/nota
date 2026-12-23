import { useMemo, useState } from "react";
import { Receipt } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/dayClock";
import { invoiceBalance, ksefState } from "@/lib/ksef/invoiceState";
import { useInvoices, useInvoiceStatuses } from "@/lib/ksef/invoicesStore";
import { findDuplicateNumbers } from "@/lib/ksef/numbering";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { money } from "@/lib/study/billing";
import { getSiteBilling } from "@/lib/study/billingStore";
import { useJobs } from "@/lib/study/jobsStore";
import type { SiteInfo } from "@/lib/study/sites";
import { CorrectionDialog } from "./CorrectionDialog";
import { InvoiceItem } from "./InvoiceItem";

const FILTERS = [{ id: "all", label: "Wszystkie" }, { id: "unpaid", label: "Niezapłacone" }, { id: "ksef", label: "Do KSeF" }] as const;
export type InvoiceFilter = (typeof FILTERS)[number]["id"];

/** Ile faktur rysuje się od razu; reszta po „Pokaż starsze”. */
const PAGE = 30;

/** B3 planu Pracy 2026-12-23: wszystkie faktury w jednym miejscu, od najnowszej, ze stanem KSeF i wpłatami. */
export function InvoicesDialog({ open, onOpenChange, dir, initialFilter = "all" }: { open: boolean; onOpenChange: (open: boolean) => void; dir: readonly SiteInfo[]; initialFilter?: InvoiceFilter }) {
  const records = useInvoices();
  const statuses = useInvoiceStatuses();
  const jobs = useJobs();
  const now = useNow(0);
  const [filter, setFilter] = useState<InvoiceFilter>(initialFilter);
  const [limit, setLimit] = useState(PAGE);
  const [correcting, setCorrecting] = useState<InvoiceRecord | null>(null);
  const names = useMemo(() => new Map(dir.map((s) => [s.id, s.name])), [dir]);
  const duplicates = useMemo(() => new Set(findDuplicateNumbers(records.map((r) => r.number))), [records]);
  const rows = useMemo(() => records.map((record) => {
    const status = statuses.get(record.id);
    const balance = invoiceBalance(record, records, statuses, jobs.get(record.siteId), now, record.source === "site" ? getSiteBilling(record.siteId).payments.reduce((n, p) => n + p.amount, 0) : 0);
    return { record, status, balance, todo: ksefState(record, status) === "todo" };
  }), [records, statuses, jobs, now]);
  const match = (f: InvoiceFilter) => rows.filter((r) => f === "all" || (f === "ksef" ? r.todo : (r.balance?.due ?? 0) > 0));
  const shown = match(filter);
  const due = rows.reduce((n, r) => n + (r.balance?.due ?? 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-lg" data-testid="invoices-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5 font-display"><Receipt className="size-5 shrink-0 text-primary-ink" aria-hidden />Faktury</DialogTitle>
          <DialogDescription>Wszystkie wystawione faktury. Nową wystawisz w zleceniu ze statusem „Zrobione” albo w rozliczeniu budowy.</DialogDescription>
        </DialogHeader>
        {records.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nie ma jeszcze żadnej faktury. Oznacz zlecenie jako „Zrobione” i wybierz „Faktura” albo wystaw ją z rozliczenia w karcie budowy.</p>
        ) : (
          <>
            {due > 0 && <p className="rounded-field bg-primary/10 px-3 py-2 text-sm" data-testid="invoices-due">Do zapłaty z faktur: <span className="font-mono font-semibold tabular-nums">{money(due / 100)}</span></p>}
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filtr faktur">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => { setFilter(f.id); setLimit(PAGE); }}
                  className={cn("pressable rounded-full border px-2.5 py-0.5 text-xs coarse:min-h-11 coarse:px-3 coarse:text-sm",
                    filter === f.id ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                  {f.label} ({match(f.id).length})
                </button>
              ))}
            </div>
            {shown.length === 0 && <p className="ui-hint">{filter === "ksef" ? "Wszystkie faktury z NIP-em nabywcy są już wgrane." : "Wszystkie faktury są zapłacone."}</p>}
            <ul className="space-y-2" aria-label="Lista faktur">
              {shown.slice(0, limit).map(({ record, status, balance }) => (
                <InvoiceItem key={record.id} record={record} status={status} balance={balance} job={jobs.get(record.siteId)} duplicate={duplicates.has(record.number)} siteName={names.get(record.siteId)} onCorrect={() => setCorrecting(record)} />
              ))}
            </ul>
            {shown.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="pressable text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground coarse:min-h-11">Pokaż starsze ({shown.length - limit})</button>}
          </>
        )}
      </DialogContent>
      <CorrectionDialog record={correcting} onClose={() => setCorrecting(null)} />
    </Dialog>
  );
}
