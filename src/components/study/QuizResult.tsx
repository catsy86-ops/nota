import type { CSSProperties } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cardVariant } from "@/components/ui/card";
import { pluralPl } from "@/lib/plural";
import { PenCircle } from "./PenCircle";

const streakLabel = (n: number) => `${n} ${n === 1 ? "dzień" : "dni"}`;

/** Liczba wyniku zakreślona długopisem, z mianownikiem obok — wspólna dla rundy i egzaminu. */
function Score({ correct, total }: { correct: number; total: number }) {
  return (
    <p className="font-mono text-6xl font-semibold leading-none tabular-nums text-primary-ink">
      {/* R3 (Faza 5): wynik liczy w górę (400 ms), potem pióro go zakreśla (300 ms). Cyfry w DOM są od razu końcowe. */}
      <PenCircle className="px-4 py-2" draw={400}>
        <span className="count-up" style={{ "--count": correct } as CSSProperties}>{correct}</span>
      </PenCircle>
      <span className="ml-2 text-2xl text-muted-foreground">/{total}</span>
    </p>
  );
}

/**
 * Wynik rundy jako osobny ekran (plan wyglądu 2026-12-13, Faza 4): liczba zakreślona długopisem, ile pytań wróci
 * jutro, tematy do poprawy w jednej linii i „Jeszcze raz”.
 */
export function QuizResult({
  correct,
  total,
  again,
  missedTopics,
  streak,
  streakGrew,
  missedCount,
  due,
  scopeKind,
  nextDue,
  onAgain,
  onMissed,
  onDue,
  onAll,
}: {
  correct: number;
  total: number;
  /** Pytania z tej rundy ocenione jako „Powtórz jutro” — wrócą następnego dnia. */
  again: number;
  /** Nazwy tematów z błędem. */
  missedTopics: string[];
  streak: number;
  streakGrew: boolean;
  /** Wszystkie pytania z błędem do powtórki (nie tylko z tej rundy). */
  missedCount: number;
  due: number;
  scopeKind: "all" | "topic" | "missed" | "due" | "topics";
  nextDue: string | null;
  onAgain: () => void;
  onMissed: () => void;
  onDue: () => void;
  onAll: () => void;
}) {
  const percent = Math.round((correct / total) * 100);
  return (
    <section aria-label="Wynik rundy" className={cn(cardVariant(), "space-y-5 p-5 sm:p-7")}>
      <Score correct={correct} total={total} />
      <p className="text-base">
        {percent === 100 ? "Bezbłędnie." : percent >= 70 ? "Dobrze." : "Warto wrócić do listy i tablicy."}
        {again > 0 && <span className="text-muted-foreground"> {again} {pluralPl(again, ["pytanie wróci", "pytania wrócą", "pytań wróci"])} jutro.</span>}
      </p>
      {streak > 1 && (
        <p className="text-sm">
          <span className="font-medium tabular-nums">{streakGrew ? `${streak}. dzień z rzędu` : `Seria: ${streakLabel(streak)}`}</span>
          <span className="text-muted-foreground">{streakGrew ? " — seria trwa." : " — dzisiejsza runda już się liczy."}</span>
        </p>
      )}
      {missedTopics.length > 0 ? (
        <p className="text-sm" data-testid="quiz-missed-topics">
          <span className="font-medium">Do poprawy: </span>
          {missedTopics.join(" · ")}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Wszystkie tematy z tej rundy zaliczone.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onAgain} className="coarse:h-11"><RotateCcw className="mr-1.5 size-4" />Jeszcze raz</Button>
        {scopeKind === "all" && missedCount > 0 && (
          <Button variant="outline" onClick={onMissed} className="coarse:h-11">Powtórka błędów ({missedCount})</Button>
        )}
        {scopeKind !== "due" && due > 0 && (
          <Button variant="outline" onClick={onDue} className="coarse:h-11">Na dziś: {due}</Button>
        )}
        {scopeKind !== "all" && <Button variant="outline" onClick={onAll} className="coarse:h-11">Wróć do wszystkich</Button>}
      </div>
      {scopeKind === "due" && due === 0 && (
        <p className="text-sm text-muted-foreground">Powtórki na dziś zrobione.{nextDue && <> Następne: {nextDue}.</>}</p>
      )}
    </section>
  );
}

/** Wynik egzaminu próbnego: wynik zakreślony, tematy z liczbami, egzamin nie rusza powtórek. */
export function ExamResult({
  correct,
  total,
  minutes,
  byTopic,
  topicName,
  hasWeak,
  onWeak,
  onClose,
}: {
  correct: number;
  total: number;
  minutes: number;
  byTopic: Record<string, [number, number]>;
  topicName: (id: string) => string;
  hasWeak: boolean;
  onWeak: () => void;
  onClose: () => void;
}) {
  return (
    <section aria-label="Wynik egzaminu" className={cn(cardVariant(), "space-y-5 p-5 sm:p-7")}>
      <div className="flex flex-wrap items-end gap-4">
        <Score correct={correct} total={total} />
        <p className="pb-1 text-sm text-muted-foreground">Egzamin próbny · {minutes} min</p>
      </div>
      <div>
        <h3 className="section-caps mb-2">Według tematów</h3>
        <ul className="space-y-1.5">
          {Object.entries(byTopic).map(([topic, [good, all]]) => (
            <li key={topic} className="flex items-center justify-between gap-2 text-sm">
              <span>{topicName(topic)}</span>
              <span className="font-mono tabular-nums text-muted-foreground">{good}/{all}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="ui-hint">Egzamin nie zmienia powtórek, tablicy ani serii.</p>
      <div className="flex flex-wrap gap-2">
        {hasWeak && <Button onClick={onWeak} className="coarse:h-11">Ćwicz słabe tematy</Button>}
        <Button variant="outline" onClick={onClose} className="coarse:h-11">Zakończ</Button>
      </div>
    </section>
  );
}
