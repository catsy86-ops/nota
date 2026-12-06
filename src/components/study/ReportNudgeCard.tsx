import { ClipboardList, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { requestJournalReport } from "@/lib/study/reportLink";
import { dismissReportNudgeCard, useReportNudgeCard } from "@/lib/study/reportNudgeCard";

/**
 * D-4 (W2.5): „Raport gotowy” przy otwartej Pracy — karta nad zakładkami zamiast dymka u góry, który zasłaniał
 * kartę budowy. Widoczna na każdej zakładce (komputer zaczyna od Quizu). Raport dnia na Budowie się nie pokazuje:
 * główna akcja jest wtedy „Zakończ dzień” (P1.1).
 */
export function ReportNudgeCard({ tab, onOpen }: { tab: string; onOpen: () => void }) {
  const nudge = useReportNudgeCard();
  if (!nudge || (nudge.req.endDay && tab === "site")) return null;
  return (
    <aside aria-label={nudge.title} data-testid="report-nudge-card" className={cn(cardVariant("status", "info"), "flex items-start gap-3 bg-primary/10 p-3 text-sm")}>
      <ClipboardList className="mt-0.5 size-4 shrink-0 text-primary-ink" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="leading-relaxed"><span className="font-semibold">{nudge.title}.</span> {nudge.description}</p>
        <Button type="button" size="sm" className="coarse:min-h-11" onClick={() => { dismissReportNudgeCard(); requestJournalReport(nudge.req); onOpen(); }}>{nudge.label}</Button>
      </div>
      <Button type="button" onClick={dismissReportNudgeCard} aria-label="Zamknij przypomnienie o raporcie" variant="ghost" size="icon-sm" className="-m-1 rounded-full text-muted-foreground">
        <X className="size-4" aria-hidden />
      </Button>
    </aside>
  );
}
