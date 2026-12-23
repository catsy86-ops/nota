import { useMemo, useState } from "react";
import { Receipt } from "lucide-react";
import { StatusPanel } from "@/components/StatusPanel";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useNow } from "@/lib/dayClock";
import { invoiceBalances, ksefState } from "@/lib/ksef/invoiceState";
import { useInvoices, useInvoiceStatuses } from "@/lib/ksef/invoicesStore";
import { findDuplicateNumbers } from "@/lib/ksef/numbering";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { money } from "@/lib/study/billing";
import { useSitePaid } from "@/lib/study/billingStore";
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
  const sitePaid = useSitePaid();
  const now = useNow(0);
  const [filter, setFilter] = useState<InvoiceFilter>(initialFilter);
  const [limit, setLimit] = useState(PAGE);
  const [correcting, setCorrecting] = useState<InvoiceRecord | null>(null);
  const names = useMemo(() => new Map(dir.map((s) => [s.id, s.name])), [dir]);
  const duplicates = useMemo(() => new Set(findDuplicateNumbers(records.map((r) => r.number))), [records]);
  const rows = useMemo(() => {
    const balances = invoiceBalances(records, statuses, { job: (id) => jobs.get(id), sitePaid }, now);
    return records.map((record) => {
      const status = statuses.get(record.id);
      return { record, status, balance: balances.get(record.id) ?? null, todo: ksefState(record, status) === "todo" };
    });
  }, [records, statuses, jobs, sitePaid, now]);
  const match = (f: InvoiceFilter) => rows.filter((r) => f === "all" || (f === "ksef" ? r.todo : (r.balance?.due ?? 0) > 0));
  const shown = match(filter);
  const due = rows.reduce((n, r) => n + (r.balance?.due ?? 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-lg" data-testid="invoices-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5"><Receipt className="size-5 shrink-0 text-primary-ink" aria-hidden />Faktury</DialogTitle>
          <DialogDescription>Wszystkie wystawione faktury. Nową wystawisz w zleceniu ze statusem „Zrobione” albo w rozliczeniu budowy.</DialogDescription>
        </DialogHeader>
        {records.length === 0 ? (
          <StatusPanel size="inline" title="Nie masz jeszcze żadnej faktury" description="Oznacz zlecenie jako „Zrobione” i wybierz „Faktura” albo wystaw ją z rozliczenia w karcie budowy." />
        ) : (
          <>
            {due > 0 && <p className="rounded-field bg-primary/10 px-3 py-2 text-sm" data-testid="invoices-due">Do zapłaty z faktur: <span className="font-mono font-semibold tabular-nums">{money(due / 100)}</span></p>}
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filtr faktur">
              {FILTERS.map((f) => (
                <Button key={f.id} type="button" variant="chip" size="chip" aria-pressed={filter === f.id} onClick={() => { setFilter(f.id); setLimit(PAGE); }}>
                  {f.label} ({match(f.id).length})
                </Button>
              ))}
            </div>
            {shown.length === 0 && <p className="ui-hint">{filter === "ksef" ? "Wszystkie faktury z NIP-em nabywcy są już wgrane." : "Wszystkie faktury są zapłacone."}</p>}
            <ul className="space-y-2" aria-label="Lista faktur">
              {shown.slice(0, limit).map(({ record, status, balance }) => (
                <InvoiceItem key={record.id} record={record} status={status} balance={balance} job={jobs.get(record.siteId)} duplicate={duplicates.has(record.number)} siteName={names.get(record.siteId)} onCorrect={() => setCorrecting(record)} />
              ))}
            </ul>
            {shown.length > limit && <LinkButton onClick={() => setLimit((n) => n + PAGE)} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">Pokaż starsze ({shown.length - limit})</LinkButton>}
          </>
        )}
      </DialogContent>
      <CorrectionDialog record={correcting} onClose={() => setCorrecting(null)} />
    </Dialog>
  );
}
