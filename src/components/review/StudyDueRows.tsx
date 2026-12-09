import { HardHat, ChevronRight } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { useStudyReady } from "@/lib/study/data";
import { useStudyJournal, useStudySites } from "@/lib/study/store";
import { useJobs } from "@/lib/study/jobsStore";
import { studyReminders } from "@/lib/study/reminders";
import { studyDueRows } from "@/lib/study/dueRows";
import { cardVariant } from "@/components/ui/card";
import { useNow } from "@/lib/dayClock";

/**
 * Terminy z działu Praca (serwis, zamówienia bez dostawy, otwarte problemy) — tylko do odczytu.
 * Ładowany leniwie z Dziś i z Terminów, żeby dane Pracy nie weszły do paczki startowej.
 * Bez wierszy nic nie pokazuje.
 */
export function StudyDueRows({ onOpenStudy }: { onOpenStudy: (siteId?: string) => void }) {
  const ready = useStudyReady();
  if (!ready) return null;
  return <StudyDueRowsList onOpenStudy={onOpenStudy} />;
}

function StudyDueRowsList({ onOpenStudy }: { onOpenStudy: (siteId?: string) => void }) {
  const journal = useStudyJournal();
  const sites = useStudySites();
  const jobs = useJobs();
  // Po północy serwis i zamówienia z terminem „na dziś” mają przejść do listy — `useNow` odświeża się wtedy
  // (i co minutę), bez `Date.now()` w renderze.
  const now = useNow();
  const rows = studyDueRows(studyReminders(journal, now, sites, jobs));
  if (rows.length === 0) return null;
  return (
    <section aria-label="Terminy z Praca" data-testid="study-due" className={`${cardVariant()} p-4 sm:p-5 space-y-3`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="section-label gap-2">
          <HardHat className="size-3.5" aria-hidden />
          Praca
          <AnimatedNumber value={rows.length} className="stamp-tag normal-case text-primary-ink" data-testid="study-due-count" />
        </h2>
        <Button variant="ghost" size="sm" onClick={() => onOpenStudy()} className="coarse:h-11">
          Otwórz Pracę<ChevronRight className="ml-0.5 size-4" aria-hidden />
        </Button>
      </div>
      <ul className="divide-y divide-border/50">
        {rows.map((row, i) => (
          <li
            key={row.key}
            data-study-due={row.kind}
            className="rise-in py-2"
            style={{ "--i": i } as React.CSSProperties}
          >
            {/* Wiersz z budową otwiera jej kartę (`/praca?budowa=`), pozostałe wiersze są tylko informacją. */}
            {row.siteId ? (
              <button type="button" onClick={() => onOpenStudy(row.siteId ?? undefined)} aria-label={`${row.title}: karta budowy`} className="pressable block w-full rounded-control text-left coarse:min-h-11">
                <p className="text-sm">{row.title}</p>
                {row.detail && <p className="ui-hint mt-0.5">{row.detail}</p>}
              </button>
            ) : (
              <>
                <p className="text-sm">{row.title}</p>
                {row.detail && <p className="ui-hint mt-0.5">{row.detail}</p>}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default StudyDueRows;
