import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Wrench } from "lucide-react";
import { StatusPanel } from "@/components/StatusPanel";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatBoth, formatIn } from "@/lib/format/money";
import { useInvoicedBySite } from "@/lib/ksef/invoicesStore";
import { JOB_STATUS_LABEL, jobCurrency, jobPayable, sortJobs, termLabel, unpaidTotal, type Job } from "@/lib/study/jobs";
import { QUOTE_STATE_LABEL, quoteStamp, quoteState, sinceLabel } from "@/lib/study/quoteDoc";
import { matchesQuoteFilter, monthKeyOf, QUOTE_FILTERS, monthLabel, quoteReview, shiftMonth, type QuoteFilter } from "@/lib/study/quoteReview";
import type { SiteInfo } from "@/lib/study/sites";
import { AnimatePresence, m as motion } from "framer-motion";
import { listItemMotion } from "@/lib/cardMotion";
import { useMotionPref } from "@/hooks/useMotionPref";
import { useNow } from "@/lib/dayClock";

/**
 * Lista „Zlecenia” (H3.4): fuchy od tych, które czekają na termin, przez wyceny, do zapłaconych,
 * z sumą „Niezapłacone” (zrobione, a jeszcze bez zapłaty). Stuknięcie otwiera kartę zlecenia.
 */
export function JobsDialog({ open, onOpenChange, jobs, dir, onOpen, onNew }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobs: ReadonlyMap<string, Job>;
  dir: readonly SiteInfo[];
  onOpen: (siteId: string) => void;
  onNew: () => void;
}) {
  const rowMotion = listItemMotion(useMotionPref().reduced);
  const rows = useMemo(() => {
    const names = new Map(dir.map((s) => [s.id, s]));
    return sortJobs([...jobs].map(([id, j]) => ({ ...j, id, site: names.get(id) }))).filter((r) => r.site);
  }, [jobs, dir]);
  const invoiced = useInvoicedBySite();
  const unpaid = unpaidTotal(jobs, invoiced);
  const unpaidEur = unpaidTotal(jobs, invoiced, "EUR");
  // Przegląd wycen (5.4): filtr stanu i sumy bieżącego miesiąca; chowa się, dopóki żadna wycena nie została wysłana.
  const [filter, setFilter] = useState<QuoteFilter>("all");
  const anySent = useMemo(() => [...jobs.values()].some((j) => quoteState(j.doc) !== "draft"), [jobs]);
  // Miesiąc z zegara doby (północ, powrót na kartę) — 1. dnia sumy przechodzą na nowy miesiąc.
  const now = useNow(0);
  // KW4: przesunięcie od bieżącego miesiąca, więc 1. dnia „bieżący” sam się przesuwa.
  const [back, setBack] = useState(0);
  const month = shiftMonth(monthKeyOf(now), -back);
  const review = useMemo(() => quoteReview(jobs.values(), month), [jobs, month]);
  const shown = anySent && filter !== "all" ? rows.filter((r) => matchesQuoteFilter(r, filter)) : rows;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="jobs-dialog">
        <DialogHeader>
          <DialogTitle>Zlecenia</DialogTitle>
          <DialogDescription>Twoje zlecenia własne, osobno od budów szefa. Raport do szefa ich nie pokazuje.</DialogDescription>
        </DialogHeader>
        {unpaid + unpaidEur > 0 && (
          <p className="rounded-field bg-primary/10 px-3 py-2 text-sm" data-testid="jobs-unpaid">
            Niezapłacone: <span className="font-mono font-semibold tabular-nums">{formatBoth(unpaid, unpaidEur)}</span>
          </p>
        )}
        {anySent && (
          <div className="flex items-center gap-1 rounded-field bg-muted/50 px-1 py-1" data-testid="jobs-review">
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Poprzedni miesiąc" onClick={() => setBack((n) => n + 1)} className="shrink-0 coarse:size-11"><ChevronLeft className="size-4" aria-hidden /></Button>
            <p className="ui-meta min-w-0 flex-1 py-1 text-center" aria-live="polite">
            <span className="block font-medium text-foreground first-letter:uppercase">{back === 0 ? "W tym miesiącu" : monthLabel(month)}</span>
            wysłane {review.sent.count} ({formatBoth(review.sent.total, review.sent.eur ?? 0)}) · przyjęte {review.accepted.count} · odrzucone {review.rejected.count}
            {review.rate !== null && <> · skuteczność <span className="font-semibold text-foreground">{review.rate}%</span></>}
            </p>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Następny miesiąc" disabled={back === 0} onClick={() => setBack((n) => Math.max(0, n - 1))} className="shrink-0 coarse:size-11"><ChevronRight className="size-4" aria-hidden /></Button>
          </div>
        )}
        {anySent && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtr stanu wyceny" data-testid="jobs-filter">
            {QUOTE_FILTERS.map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                className={cn("pressable rounded-full border px-2.5 py-0.5 text-xs coarse:min-h-11 coarse:px-3 coarse:text-sm",
                  filter === f ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                {f === "all" ? "Wszystkie" : QUOTE_STATE_LABEL[f]}
              </button>
            ))}
          </div>
        )}
        {rows.length > 0 && shown.length === 0 && <p className="ui-hint" data-testid="jobs-filter-empty">Żadne zlecenie nie ma stanu „{filter === "all" ? "" : QUOTE_STATE_LABEL[filter]}”.</p>}
        {rows.length === 0 ? (
          <StatusPanel size="inline" title="Nie masz jeszcze zleceń własnych" description="Załóż pierwsze: klient, adres i co zrobić." />
        ) : (
          <ul className="-mx-1 max-h-[60dvh] space-y-1 overflow-y-auto px-1" aria-label="Lista zleceń">
            <AnimatePresence initial={false}>
            {shown.map((r) => {
              const total = jobPayable(r, invoiced.get(r.id));
              return (
                <motion.li key={r.id} {...rowMotion}>
                  <button type="button" onClick={() => onOpen(r.id)}
                    className="pressable flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-field border border-border px-3 py-2 text-left hover:bg-muted coarse:min-h-11 sm:flex-nowrap">
                    <Wrench className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 phone:basis-[calc(100%-1.5rem)]">
                      <span className="block truncate text-sm font-medium">{r.site!.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {r.status === "booked" && r.term ? termLabel(r.term) : r.status === "quote" && quoteState(r.doc) !== "draft"
                          ? `${QUOTE_STATE_LABEL[quoteState(r.doc)]} ${sinceLabel(quoteStamp(r.doc))}${r.site!.investor ? ` · ${r.site!.investor}` : ""}`
                          : r.site!.investor || r.scope || "—"}
                      </span>
                    </span>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-2xs phone:ml-6",
                      r.status === "done" ? "bg-primary/15 font-medium text-primary-ink" : r.status === "paid" ? "text-muted-foreground" : "bg-muted text-foreground")}>
                      {JOB_STATUS_LABEL[r.status]}
                    </span>
                    <span className="w-20 shrink-0 text-right font-mono text-xs tabular-nums phone:ml-auto">{total > 0 ? formatIn(jobCurrency(r), total) : "—"}</span>
                  </button>
                </motion.li>
              );
            })}
            </AnimatePresence>
          </ul>
        )}
        <Button type="button" variant="outline" onClick={onNew} className="coarse:h-11"><Plus className="size-4" aria-hidden />Nowe zlecenie</Button>
      </DialogContent>
    </Dialog>
  );
}
