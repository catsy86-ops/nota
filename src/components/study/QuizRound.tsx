import { useEffect, useState, type RefObject } from "react";
import { ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cardVariant } from "@/components/ui/card";
import { FLASH_MISS, isFlash, type RoundQuestion } from "@/lib/study/quiz";
import { LeechHint } from "./LeechHint";

const LETTERS = ["A", "B", "C", "D"];
/** Ile czeka drugie stuknięcie w „✕”, zanim przycisk wróci do zwykłego stanu. */
const ABORT_ARM_MS = 4000;

/**
 * Runda quizu (plan wyglądu 2026-12-13, Faza 4): postęp kratkami zeszytu wypełnianymi kreską, pytanie ok. 24 px,
 * odpowiedzi jako kafle 64 px z dużą literą, „✕” w rogu z potwierdzeniem w drugim stuknięciu.
 * Stan rundy (odpowiedzi, oceny, egzamin) trzyma `QuizPanel`; tu tylko widok.
 */
export function QuizRound({
  round,
  index,
  picked,
  answers,
  examMode,
  secondsLeft,
  examAnnounce,
  label,
  grade,
  leech,
  onAnswer,
  onGrade,
  onNext,
  onAbort,
  nextRef,
  questionRef,
  explainRef,
  gradeRef,
}: {
  round: RoundQuestion[];
  index: number;
  picked: number | null;
  answers: (number | null)[];
  examMode: boolean;
  secondsLeft: number;
  examAnnounce: string;
  /** Zakres i temat bieżącego pytania, np. „Na dziś · Woda użytkowa”. */
  label: string;
  grade: boolean;
  /** Pytanie często mylone (NA2): liczba pomyłek i temat do przeczytania; `null` = bez podpowiedzi. */
  leech: { lapses: number; topic: string } | null;
  onAnswer: (choice: number) => void;
  onGrade: (ok: boolean) => void;
  onNext: () => void;
  onAbort: () => void;
  nextRef: RefObject<HTMLButtonElement | null>;
  questionRef: RefObject<HTMLHeadingElement | null>;
  explainRef: RefObject<HTMLParagraphElement | null>;
  gradeRef: RefObject<HTMLDivElement | null>;
}) {
  const current = round[index];
  const answered = picked !== null;
  // Egzamin: odpowiedź nie pokazuje, czy była dobra, i nie ma wyjaśnienia do końca.
  const reveal = answered && !examMode;
  // Fiszka (NA3): najpierw odsłonięcie odpowiedzi, potem samoocena; ocena jest odpowiedzią na pytanie.
  const flash = isFlash(current);
  const [shownId, setShownId] = useState<string | null>(null);
  const shown = answered || shownId === current.id;
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), ABORT_ARM_MS);
    return () => window.clearTimeout(id);
  }, [armed]);

  return (
    <section aria-label="Quiz" className={cn(cardVariant(), "space-y-5 p-5 sm:p-7")}>
      <div className="flex items-center gap-3">
        {/* Przerwanie rundy w połowie (§8 P3): pierwsze stuknięcie pyta, drugie wraca do startu.
            Odpowiedzi już zapisane w powtórkach zostają. */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (armed ? onAbort() : setArmed(true))}
          aria-label={armed ? "Potwierdź: przerwij rundę" : "Przerwij rundę"}
          className={cn("-ml-2 shrink-0 gap-1 px-2 coarse:h-11 coarse:min-w-11", armed && "text-destructive-ink hover:text-destructive-ink")}
        >
          <X className="size-5" aria-hidden />
          {armed && <span aria-hidden>Przerwać?</span>}
        </Button>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          Pytanie {index + 1} z {round.length}
          {examMode && (
            <>
              {" · zostało "}
              <span role="timer" aria-label={`Pozostały czas: ${Math.floor(secondsLeft / 60)} min ${secondsLeft % 60} s`} data-testid="exam-timer">
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
              </span>
              <span className="sr-only" aria-live="polite" data-testid="exam-announce">{examAnnounce}</span>
            </>
          )}
        </span>
        <span className="ml-auto min-w-0 truncate rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">{label}</span>
      </div>

      {/* Postęp kratkami zeszytu, jedna na pytanie (§8 W2): odpowiedziane przekreślone długopisem, bieżąca w ramce akcentu. */}
      <div className="flex gap-1" aria-hidden data-testid="quiz-progress">
        {round.map((q, i) => {
          const done = answers[i] !== null && answers[i] !== undefined;
          return (
            <span
              key={q.id}
              className={cn(
                "relative aspect-square max-w-5 flex-1 rounded-[3px] border",
                i === index ? "border-primary border-2" : done ? "border-primary/50" : "border-border",
              )}
            >
              {done && (
                <svg viewBox="0 0 10 10" className="absolute inset-0 size-full text-primary-ink">
                  <path d="M2 8 L8 2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              )}
            </span>
          );
        })}
      </div>

      <h2 ref={questionRef} tabIndex={-1} className="font-display text-2xl leading-snug outline-hidden text-balance">{current.question}</h2>

      {flash && !shown && (
        <Button type="button" variant="outline" onClick={() => setShownId(current.id)} className="h-16 w-full rounded-card text-base">Pokaż odpowiedź</Button>
      )}
      {flash && shown && (
        <div className="space-y-3" aria-live="polite">
          <p className="rise-in rounded-card border border-border bg-background px-4 py-4 text-lg leading-relaxed wrap-break-word" data-testid="flash-answer">{current.options[0]}</p>
          {!answered && (
            <div role="group" aria-label="Znasz odpowiedź?" className="grid grid-cols-2 gap-2.5">
              <Button type="button" variant="outline" onClick={() => onAnswer(FLASH_MISS)} className="h-14 text-base">Nie umiem</Button>
              <Button type="button" onClick={() => onAnswer(current.correct)} className="h-14 text-base">Umiem</Button>
            </div>
          )}
        </div>
      )}
      {!flash && <div role="group" aria-label="Odpowiedzi" className="grid gap-2.5">
        {current.options.map((opt, i) => {
          const isCorrect = i === current.correct;
          const isPicked = i === picked;
          return (
            <button
              key={opt}
              type="button"
              disabled={answered}
              onClick={() => onAnswer(i)}
              aria-pressed={isPicked}
              className={cn(
                "pressable flex min-h-16 items-stretch overflow-hidden rounded-card border text-left text-base transition-colors duration-fast",
                !answered && "border-border bg-background hover:border-primary/60 hover:bg-primary/5",
                reveal && isCorrect && "border-success-ink/60 bg-success/10",
                reveal && isPicked && !isCorrect && "border-destructive/60 bg-destructive/10",
                reveal && !isCorrect && !isPicked && "border-border bg-background opacity-60",
                examMode && answered && isPicked && "border-primary bg-primary/10",
                // R2 (Faza 5): dobra odpowiedź unosi kafel, zła nim drga — tylko wybrany kafel i tylko poza egzaminem.
                reveal && isPicked && (isCorrect ? "quiz-ok" : "quiz-bad"),
              )}
            >
              {/* Duża litera na marginesie kafla — jak numer odpowiedzi w zeszycie (A–D albo 1–4 z klawiatury). */}
              <span className="grid w-12 shrink-0 place-items-center border-r border-inherit font-display text-xl font-semibold text-muted-foreground">
                {/* Ptaszek i skośna kreska rysowane piórem (`pen-draw`, 200 ms). */}
                {reveal && isCorrect ? (
                  <svg viewBox="0 0 24 24" className="size-6 text-success-ink" role="img" aria-label="Poprawna">
                    <path d="M5 12.5 L10 17.5 L19 7" pathLength={1} className="pen-draw" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : reveal && isPicked ? (
                  <svg viewBox="0 0 24 24" className="size-6 text-destructive-ink" role="img" aria-label="Błędna">
                    <path d="M7 18 L17 6" pathLength={1} className="pen-draw" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                  </svg>
                ) : LETTERS[i]}
              </span>
              <span className="flex flex-1 items-center px-3.5 py-3">{opt}</span>
            </button>
          );
        })}
      </div>}

      {reveal && (
        <p ref={explainRef} className="rise-in rounded-card bg-muted/60 px-3.5 py-3 text-sm leading-relaxed phone:scroll-mb-40" aria-live="polite">
          <span className="font-medium">{flash ? (picked === current.correct ? "Umiesz. " : "Wróci jutro. ") : picked === current.correct ? "Dobrze. " : "Nie tym razem. "}</span>
          {current.explanation}
        </p>
      )}
      {reveal && leech && <LeechHint lapses={leech.lapses} topicId={leech.topic} />}
      {reveal && !examMode && !flash && (
        // P6 planu rozwoju (przegląd `ux-heuristics`): pytanie nad przyciskami i nazwy mówiące, co ocena robi z powtórką —
        // samo „Od nowa” wyglądało jak restart rundy. Wartości bez zmian (q 1 / q 4 w `srs.ts`).
        <div ref={gradeRef} className="space-y-1.5 phone:scroll-mb-40">
          <p id="quiz-grade-label" className="ui-meta">Jak poszło?</p>
          <div role="group" aria-labelledby="quiz-grade-label" className="flex gap-2">
            {([{ ok: false, label: "Powtórz jutro" }, { ok: true, label: "Umiem" }] as const).map(({ ok, label: l }) => (
              <Button
                key={l}
                type="button"
                variant={grade === ok ? "default" : "outline"}
                aria-pressed={grade === ok}
                onClick={() => onGrade(ok)}
                className="flex-1 coarse:h-11"
              >
                {l}
              </Button>
            ))}
          </div>
        </div>
      )}
      {/* Na telefonie przyklejone „Dalej” zasłania koniec długiego objaśnienia: przerwa tej wysokości pozwala przewinąć tekst ponad przycisk (§8 P4). */}
      {answered && <div aria-hidden className="phone:h-16" />}
      {/* Telefon: „Dalej” przyklejony nad dolnym paskiem — bez przewijania pod objaśnienie po każdej odpowiedzi.
          Bezpośrednio w sekcji: `sticky` działa tylko w obrębie rodzica, a sekcja sięga pod dolny pasek. */}
      {answered && (
        <div data-sticky-action className="phone:sticky phone:bottom-[calc(5.5rem+env(safe-area-inset-bottom))] phone:z-raised phone:-mx-5 phone:bg-card/95 phone:px-5 phone:py-2 phone:backdrop-blur-sm">
          <Button ref={nextRef} onClick={onNext} className="phone:h-12 phone:w-full phone:text-base">
            {index < round.length - 1 ? "Dalej" : "Zobacz wynik"}
            <ArrowRight className="ml-1.5 size-4" />
          </Button>
        </div>
      )}
    </section>
  );
}
