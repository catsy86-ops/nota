import { ClipboardList } from "lucide-react";
import { HintCard } from "@/components/guide/OnceHint";
import { requestJournalReport } from "@/lib/study/reportLink";
import { dismissReportNudgeCard, useReportNudgeCard } from "@/lib/study/reportNudgeCard";
import { localDayKey } from "@/lib/dayDone";
import { useNow } from "@/lib/dayClock";

/**
 * D-4 (W2.5): „Raport gotowy” przy otwartej Pracy — karta nad zakładkami zamiast dymka u góry, który zasłaniał
 * kartę budowy. Widoczna na każdej zakładce, także na Budowie (główna akcja nie zawsze jest wtedy „Zakończ dzień”,
 * a znacznik „przypomniano” jest już zapisany). Znika o północy — raport dotyczy dnia, w którym przyszedł.
 */
export function ReportNudgeCard({ onOpen }: { onOpen: () => void }) {
  const nudge = useReportNudgeCard();
  const today = localDayKey(new Date(useNow(0)));
  if (!nudge || nudge.day !== today) return null;
  return (
    <HintCard
      label={nudge.title}
      icon={ClipboardList}
      title={`${nudge.title}.`}
      action={{ label: nudge.label, primary: true, onClick: () => { dismissReportNudgeCard(); requestJournalReport(nudge.req); onOpen(); } }}
      onClose={dismissReportNudgeCard}
      closeLabel="Zamknij przypomnienie o raporcie"
      testId="report-nudge-card"
    >
      {nudge.description}
    </HintCard>
  );
}
