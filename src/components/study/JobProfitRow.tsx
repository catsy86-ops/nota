import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { localDayKey } from "@/lib/dayDone";
import { CURRENCY_SIGN, formatIn } from "@/lib/format/money";
import { useInvoicedBySite } from "@/lib/ksef/invoicesStore";
import { toast } from "@/lib/notify";
import { amountInput, durationPl, parseAmount } from "@/lib/study/billing";
import { useMileage } from "@/lib/study/companyPrefs";
import { siteExtraWorks } from "@/lib/study/extraWorks";
import { jobProfit, profitNotes, profitSummary, unpricedText, type JobProfit } from "@/lib/study/jobProfit";
import type { Job } from "@/lib/study/jobs";
import { setJobOtherCosts } from "@/lib/study/jobsStore";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { entrySiteId } from "@/lib/study/siteKey";
import type { SiteInfo } from "@/lib/study/sites";
import { useSiteMaterialUsage } from "@/lib/study/useSiteMaterialUsage";
import { cn } from "@/lib/utils";
import { QuoteVsActualPanel } from "./QuoteVsActualPanel";

const MATERIAL_LABEL: Readonly<Record<JobProfit["material"]["source"], string>> = {
  used: "Materiał z wpisów", quote: "Materiał z wyceny (ceny zakupu)", none: "Materiał",
};

/**
 * „Zysk” w panelu zlecenia: zwinięty wiersz z wynikiem, po rozwinięciu składniki, inne koszty i „Wycena a wykonanie”.
 * Tylko na ekranie; liczy `jobProfit.ts`.
 */
export function JobProfitRow({ site, job, journal }: { site: SiteInfo; job: Job; journal: readonly JournalEntry[] }) {
  const [open, setOpen] = useState(false);
  const usage = useSiteMaterialUsage(site);
  const trips = useMileage().entries;
  const invoiced = useInvoicedBySite().get(site.id);
  const p = useMemo(() => jobProfit({
    siteId: site.id, job, invoiced, usage, trips, works: siteExtraWorks(journal, site.id), shortages: site.shortages, hours: site.hours,
    // Robotę dodatkową dopisuje się też z domu, więc sama nie znaczy dnia na budowie.
    entryDays: journal.filter((e) => !e.extraWork && entrySiteId(e) === site.id).map((e) => localDayKey(new Date(e.at))),
  }), [site.id, site.shortages, site.hours, job, invoiced, usage, trips, journal]);
  if (!p) return null;
  const money = (n: number) => formatIn(p.currency, n);
  const unpriced = p.gaps.find((g) => g.kind === "unpriced");
  const bodyId = `job-profit-${site.id}`;
  return (
    <section aria-label="Zysk" className="rounded-field bg-muted/40 text-sm" data-testid="job-profit">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={bodyId}
        className="pressable flex w-full items-center gap-2 px-2 py-2 text-left coarse:min-h-11">
        <span className="shrink-0 font-medium">Zysk</span>
        <span className="min-w-0 flex-1 text-right">
          <span className={cn("block font-mono font-semibold tabular-nums", p.profit < 0 && "text-warning-ink")} data-testid="job-profit-summary">{profitSummary(p)}</span>
          {unpriced && <span className="ui-meta block">{unpricedText(unpriced.count)}</span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div id={bodyId} className="space-y-2 px-2 pb-2" data-testid="job-profit-details">
          <dl className="space-y-0.5 border-t border-dashed border-border pt-2">
            <Line label={p.vat ? "Od klienta, bez VAT" : "Od klienta"} value={money(p.income)} />
            {p.extra > 0 && <Line label="Roboty dodatkowe spoza wyceny" value={money(p.extra)} />}
            <Line label={MATERIAL_LABEL[p.material.source]} value={p.material.source === "none" ? "nie wpisano" : `−${money(p.material.amount)}`} />
            <Line label={p.trips.shared ? "Dojazdy (wspólne trasy po równo)" : "Dojazdy"}
              value={p.trips.count === 0 ? "nie wpisano" : p.currency === "EUR" ? formatIn("PLN", p.trips.amount) : `−${money(p.trips.amount)}`} />
            <OtherCosts siteId={site.id} job={job} sign={CURRENCY_SIGN[p.currency]} />
            {p.minutes > 0 && <Line label="Wpisane godziny" value={durationPl(p.minutes)} />}
          </dl>
          <ul className="space-y-1" data-testid="job-profit-notes">
            {profitNotes(p).map((n) => <li key={n} className="ui-hint">{n}</li>)}
          </ul>
          {/* Zużycie i stawka godzinowa są w złotych — z wyceną w euro nie ma czego porównać. */}
          {p.currency === "PLN" && <QuoteVsActualPanel site={site} job={job} />}
          <p className="ui-hint">Zysk i koszty widać tylko tutaj. Nie ma ich w PDF-ach, raportach ani w pliku budowy. Dojazdy są z kilometrówki na tym urządzeniu.</p>
        </div>
      )}
    </section>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="shrink-0 font-mono tabular-nums">{value}</dd>
    </div>
  );
}

/** Jedna kwota na wszystko, czego aplikacja nie liczy sama: wynajem, parking, pomocnik. */
function OtherCosts({ siteId, job, sign }: { siteId: string; job: Job; sign: string }) {
  const [text, setText] = useState(amountInput(job.otherCosts));
  const [shown, setShown] = useState(job.otherCosts);
  // Zmiana z innego urządzenia odświeża pole (w renderze, nie w efekcie).
  if (shown !== job.otherCosts) { setShown(job.otherCosts); setText(amountInput(job.otherCosts)); }
  const [bad, setBad] = useState(false);
  const commit = () => {
    const v = parseAmount(text, true);
    setBad(v === undefined);
    if (v === undefined) { toast.error("Inne koszty: wpisz kwotę, np. 150 albo 49,90"); return; }
    const next = v || undefined;
    if (next !== job.otherCosts) setJobOtherCosts(siteId, next);
  };
  // Zamknięcie okna (Escape, „wstecz”) odmontowuje pole bez `onBlur`, więc zapis także tutaj.
  const pending = useRef({ text, saved: job.otherCosts });
  useEffect(() => { pending.current = { text, saved: job.otherCosts }; });
  useEffect(() => () => {
    const { text: last, saved } = pending.current;
    const v = parseAmount(last, true);
    if (v !== undefined && (v || undefined) !== saved) setJobOtherCosts(siteId, v || undefined);
  }, [siteId]);
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground"><label htmlFor={`other-costs-${siteId}`}>Inne koszty (np. wynajem, parking)</label></dt>
      <dd className="flex shrink-0 items-center gap-1.5">
        <Input id={`other-costs-${siteId}`} inputMode="decimal" value={text} placeholder="0" onChange={(e) => { setText(e.target.value); setBad(false); }} onBlur={commit}
          aria-invalid={bad || undefined}
          onKeyDown={(e) => { if (e.key === "Enter") commit(); }} className="h-9 w-24 text-right font-mono tabular-nums coarse:h-11" />
        <span className="text-muted-foreground">{sign}</span>
      </dd>
    </div>
  );
}
