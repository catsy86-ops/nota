import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cardVariant } from "@/components/ui/card";
import { pluralPl } from "@/lib/plural";
import { NEW_PER_DAY } from "@/lib/study/learnPrefs";
import { PenCircle } from "./PenCircle";

/**
 * Ekran startowy quizu (plan wyglądu 2026-12-13, Faza 4): jeden wielki przycisk rundy, powtórki na dziś zakreślone
 * długopisem, egzamin, błędy i własne pytania jako linki, a regulamin zwinięty pod „Jak działają powtórki?”.
 */
export function QuizStart({
  roundSize,
  due,
  fresh,
  perDay,
  onPerDay,
  nextDue,
  firstRun,
  missed,
  ownQuestions,
  stats,
  lastExam,
  examPoolShort,
  onStart,
  onDue,
  onExam,
  onMissed,
  onOwn,
}: {
  roundSize: number;
  /** Liczba pytań do powtórki na dziś. */
  due: number;
  /** Nowe pytania, które dziś dochodzą do rundy „Na dziś” (NA1), i ustawiony limit dzienny. */
  fresh: number;
  perDay: number;
  onPerDay: (n: number) => void;
  /** „jutro”, „za 3 dni” — gdy na dziś nic nie ma. */
  nextDue: string | null;
  firstRun: boolean;
  /** Liczba pytań z błędem do powtórki. */
  missed: number;
  ownQuestions: number;
  /** „Seria: 4 dni · najlepszy: 90% · rund: 12” albo `null` przed pierwszą rundą. */
  stats: string | null;
  lastExam: string | null;
  /** Ostrzeżenie, gdy pula egzaminu jest mniejsza niż egzamin. */
  examPoolShort: string | null;
  onStart: () => void;
  onDue: () => void;
  onExam: () => void;
  onMissed: () => void;
  onOwn: () => void;
}) {
  const inRound = Math.min(roundSize, due + fresh);
  const newInRound = Math.max(0, inRound - due);
  return (
    <section aria-label="Quiz" className={cn(cardVariant(), "space-y-5 p-5 sm:p-7")}>
      <h2 className="title-section">Sprawdź, co umiesz</h2>

      {due > 0 || fresh > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="due-today">
          <p className="flex items-center gap-3 text-base">
            {due > 0 ? "Na dziś do powtórki:" : "Nowe na dziś:"}
            <PenCircle className="font-display text-2xl font-semibold tabular-nums text-primary-ink">{due > 0 ? due : fresh}</PenCircle>
          </p>
          <Button size="sm" variant="outline" onClick={onDue} className="coarse:h-11">{due > 0 ? "Powtórz" : "Ucz się nowych"}</Button>
          <p className="ui-meta basis-full">{inRound} z {due + fresh} {pluralPl(inRound, ["pytanie", "pytania", "pytań"])} w jednej rundzie{due > 0 && newInRound > 0 && `, w tym ${newInRound} ${pluralPl(newInRound, ["nowe", "nowe", "nowych"])}`}</p>
        </div>
      ) : nextDue ? (
        <p className="ui-hint" data-testid="due-today">Na dziś nic do powtórki. Następne: {nextDue}.</p>
      ) : null}

      {/* Nazwa przycisku to „Zacznij rundę”: liczba pytań jest dopiskiem dla oka (aria-hidden). */}
      <Button onClick={onStart} className="h-16 w-full sm:max-w-md justify-between rounded-card px-5 text-lg font-display font-semibold">
        Zacznij rundę
        <span aria-hidden className="flex items-center gap-1 text-sm font-normal opacity-90">{roundSize} pytań<ChevronRight className="size-5" /></span>
      </Button>

      {firstRun && (
        <p className="ui-hint" data-testid="quiz-first-run">Zacznij od pierwszej rundy: {roundSize} pytań, bez oceny. Wyniki zapiszą się same i wrócą jako powtórki.</p>
      )}
      {stats && <p className="ui-meta">{stats}</p>}

      <nav aria-label="Inne tryby quizu" className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-border/60 pt-3">
        <Button variant="link" onClick={onExam} data-testid="start-exam" className="h-auto px-2 coarse:min-h-11">Egzamin próbny</Button>
        {missed > 0 && (
          <Button variant="link" onClick={onMissed} className="h-auto px-2 coarse:min-h-11">Powtórka błędów ({missed})</Button>
        )}
        <Button variant="link" onClick={onOwn} data-testid="open-custom-questions" className="h-auto px-2 coarse:min-h-11">
          Moje pytania{ownQuestions > 0 && <span className="ml-1 font-mono tabular-nums text-muted-foreground">({ownQuestions})</span>}
        </Button>
        {lastExam && <p className="ui-meta ml-auto px-2" data-testid="last-exam">Ostatni egzamin: {lastExam}</p>}
      </nav>
      {examPoolShort && <p className="text-xs text-warning-ink" data-testid="exam-pool-warning">{examPoolShort}</p>}

      <label className="flex flex-wrap items-center gap-2 text-sm">
        Nowe pytania dziennie
        <select value={perDay} onChange={(e) => onPerDay(Number(e.target.value))} data-testid="new-per-day"
          className="h-9 rounded-field border border-border bg-background px-2 text-sm outline-hidden focus:ring-2 focus:ring-ring coarse:h-11">
          {NEW_PER_DAY.map((n) => <option key={n} value={n}>{n === 0 ? "bez nowych" : n}</option>)}
        </select>
      </label>

      <details className="group text-sm">
        <summary className="cursor-pointer list-none rounded-control py-1 font-medium text-muted-foreground hover:text-foreground coarse:min-h-11 coarse:py-3 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="mr-1 inline size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          Jak działają powtórki?
        </summary>
        <p className="mt-2 max-w-prose text-muted-foreground">
          {roundSize} pytań z poradnika, list kontrolnych i Twoich własnych. Najpierw wypadają tematy, których jeszcze nie masz w kolumnie „Umiem”.
          Błąd w temacie z kolumny „Umiem” cofa go do „W trakcie”. Każde pytanie wraca do powtórki: po dobrej odpowiedzi
          coraz rzadziej, po błędzie — następnego dnia.
        </p>
      </details>
    </section>
  );
}
