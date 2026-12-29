import { useState } from "react";
import { Input } from "@/components/ui/input";
import { CURRENCY_SIGN, formatIn } from "@/lib/format/money";
import { amountInput, parseAmount } from "@/lib/study/billing";
import { jobCurrency, jobPayableLeft, paidShortfall, type Job } from "@/lib/study/jobs";
import { useInvoicedBySite } from "@/lib/ksef/invoicesStore";
import { setJobMeta } from "@/lib/study/jobsStore";
import { toast } from "@/lib/notify";

/**
 * „Wpłacono przy rozliczeniu” (B2.10 planu końcowego) — przy statusie „Zapłacone”: kwota, którą klient faktycznie
 * zapłacił (po zaliczce). Mniej niż „do zapłaty” — reszta zostaje w „Niezapłacone” i jest pokazana tutaj. Puste pole —
 * zapłacone w całości.
 */
export function PaidAmountRow({ siteId, job }: { siteId: string; job: Job }) {
  const invoiced = useInvoicedBySite().get(siteId);
  const currency = jobCurrency(job);
  const due = jobPayableLeft(job, invoiced);
  const [text, setText] = useState(amountInput(job.paidAmount));
  const [shown, setShown] = useState(job.paidAmount);
  // Zmiana z innego urządzenia odświeża pole (w renderze, nie w efekcie).
  if (shown !== job.paidAmount) { setShown(job.paidAmount); setText(amountInput(job.paidAmount)); }
  const commit = () => {
    if (text.trim() === "") { if (job.paidAmount !== undefined) setJobMeta(siteId, { paidAmount: undefined }); return; }
    const v = parseAmount(text, true);
    if (v === undefined || v === null) { toast.error("Kwota: wpisz liczbę, np. 800 albo 799,50"); return; }
    if (v !== job.paidAmount) setJobMeta(siteId, { paidAmount: v });
  };
  const short = paidShortfall(job, invoiced);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="job-paid-amount">
      <label htmlFor={`paid-${siteId}`} className="text-muted-foreground">Wpłacono przy rozliczeniu</label>
      <Input id={`paid-${siteId}`} inputMode="decimal" value={text} placeholder={amountInput(due)} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); }} className="h-9 w-28 font-mono tabular-nums coarse:h-11" />
      <span className="text-muted-foreground">{CURRENCY_SIGN[currency]} z {formatIn(currency, due)}</span>
      {short > 0 && <span className="font-medium text-destructive-ink" data-testid="job-paid-short">brakuje {formatIn(currency, short)}</span>}
    </div>
  );
}
