import { useHoldAutoUpdate } from "@/hooks/useHoldAutoUpdate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDayClock } from "@/lib/dayClock";
import { toast } from "sonner";
import { TOPICS, topicTitle } from "@/lib/study/content";
import { buildRound, examPoolSize, examRound, isFlash, missedTopics, scoreRound, type RoundQuestion } from "@/lib/study/quiz";
import { EXAM_SECONDS, EXAM_SIZE, examAnnouncement, examResult, weakTopicsOf } from "@/lib/study/exam";
import { activeStreak, columnOf, dueToday, newToday, recordAnswers, recordExam, recordRound, useStudy, useStudyLists } from "@/lib/study/store";
import { CustomQuestionsDialog } from "./CustomQuestionsDialog";
import { OwnTopics } from "./OwnTopics";
import { ownTopicTitle, type CustomTopic } from "@/lib/study/custom";
import { newPerDayStore } from "@/lib/study/learnPrefs";
import { LEECH_LAPSES } from "@/lib/study/srs";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";
import { haptic } from "@/lib/haptics";
import { smoothBehavior } from "@/lib/scrollBehavior";
import { QuizStart } from "./QuizStart";
import { QuizRound } from "./QuizRound";
import { ExamResult, QuizResult } from "./QuizResult";

const ROUND_SIZE = 10;
const topicName = (id: string) => topicTitle(id) ?? id;
const streakLabel = (n: number) => `${n} ${n === 1 ? "dzień" : "dni"}`;

/** Z czego składa się runda: wszystko, jeden temat, pytania, które ostatnio poszły źle, albo powtórki na dziś. */
export type QuizScope = { kind: "all" } | { kind: "topic"; topic: string } | { kind: "missed" } | { kind: "due" } | { kind: "topics"; topics: string[] };

/** „jutro”, „za 3 dni”, „24.10” — kiedy wypada najbliższa powtórka. */
function nextReviewLabel(due: string, today: string): string {
  if (due === addDaysToKey(today, 1)) return "jutro";
  for (let n = 2; n <= 6; n++) if (due === addDaysToKey(today, n)) return `za ${n} dni`;
  const [, m, d] = due.split("-");
  return `${Number(d)}.${m}`;
}

/** Runda quizu: pytania z tematów, których jeszcze nie umiesz, idą na początek. */
export function QuizPanel({ scope = { kind: "all" }, onScopeChange }: { scope?: QuizScope; onScopeChange?: (s: QuizScope) => void }) {
  const study = useStudy();
  const lists = useStudyLists();
  const ownTopics = useMemo(() => study.custom.filter((e): e is CustomTopic => e.kind === "topic"), [study.custom]);
  const [ownOpen, setOwnOpen] = useState(false);
  const [round, setRound] = useState<RoundQuestion[] | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  // Ocena powtórki po odpowiedzi (q 4 „Umiem” / q 1 „Powtórz jutro”). Brak wpisu = wynik odpowiedzi.
  const [grades, setGrades] = useState<Record<string, boolean>>({});
  const [index, setIndex] = useState(0);
  // Pytania już zapisane w trakcie rundy (`recordAnswers`) — przy końcu rundy nie idą do `recordRound` drugi raz.
  const saved = useRef(new Set<string>());
  const [result, setResult] = useState<{ correct: number; missed: string[]; demoted: string[]; streak: number; streakGrew: boolean } | null>(null);
  // Egzamin próbny (P-3): koniec czasu w ms (null = nie trwa), wynik po zakończeniu i zegar do odświeżania.
  const [examEnd, setExamEnd] = useState<number | null>(null);
  const [examDone, setExamDone] = useState<{ correct: number; total: number; seconds: number; byTopic: Record<string, [number, number]> } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useHoldAutoUpdate(round !== null && result === null && examDone === null);

  const weak = useMemo(
    () => new Set(TOPICS.filter((t) => columnOf(study, t.id) !== "done").map((t) => t.id)),
    [study],
  );

  const day = useDayClock();
  const due = useMemo(() => { void day; return dueToday(study); }, [study, day]);
  const perDay = newPerDayStore.use();
  const fresh = useMemo(() => { void day; return newToday(study, lists.questions.map((q) => q.id), perDay); }, [study, lists, perDay, day]);
  // Najbliższy termin, gdy na dziś nic nie ma — żeby było wiadomo, kiedy wrócić.
  const nextDue = useMemo(() => {
    const today = localDayKey();
    const later = Object.values(study.review).map((c) => c.due).filter((d) => d > today).sort()[0];
    return later ? nextReviewLabel(later, today) : null;
  }, [study.review]);

  const start = useCallback((s: QuizScope = scope) => {
    // Powtórki: najbardziej zaległe pierwsze, potem nowe na dziś (NA1); reszta czeka na następną rundę.
    const dueIds = new Set([...due, ...fresh].slice(0, ROUND_SIZE));
    const all = lists.questions;
    const pool = s.kind === "topic" ? all.filter((q) => q.topic === s.topic)
      : s.kind === "missed" ? all.filter((q) => study.missed[q.id])
      : s.kind === "due" ? all.filter((q) => dueIds.has(q.id))
      : s.kind === "topics" ? all.filter((q) => s.topics.includes(q.topic))
      : all;
    if (pool.length === 0) {
      toast(s.kind === "due" ? "Na dziś nie ma powtórek." : "Nie ma pytań do powtórki. Rozwiąż najpierw rundę.");
      onScopeChange?.({ kind: "all" });
      return;
    }
    const next = buildRound(Math.min(ROUND_SIZE, pool.length), weak, Math.random, pool);
    setRound(next);
    setAnswers(next.map(() => null));
    setGrades({});
    saved.current = new Set();
    setIndex(0);
    setResult(null);
    setExamDone(null);
    setExamEnd(null);
  }, [weak, scope, study.missed, due, fresh, onScopeChange, lists]);

  // Egzamin: ta sama runda, ale bez wyjaśnień w trakcie, bez powtórek (SRS), tablicy i serii, z limitem czasu.
  const startExam = useCallback(() => {
    const next = examRound(EXAM_SIZE, lists.questions, lists.checklist);
    setRound(next);
    setAnswers(next.map(() => null));
    setGrades({});
    saved.current = new Set();
    setIndex(0);
    setResult(null);
    setExamDone(null);
    setExamEnd(Date.now() + EXAM_SECONDS * 1000);
  }, [lists]);

  // Koniec egzaminu (ostatnie pytanie albo czas): nieodpowiedziane liczą się jako błędne.
  const finishExam = useCallback(() => {
    if (!round || examEnd === null) return;
    const { correct, total, byTopic } = examResult(round, answers);
    const seconds = Math.min(EXAM_SECONDS, Math.round((Date.now() - (examEnd - EXAM_SECONDS * 1000)) / 1000));
    recordExam({ at: Date.now(), correct, total, seconds, byTopic });
    setExamDone({ correct, total, seconds, byTopic });
    setExamEnd(null);
  }, [round, answers, examEnd]);

  // Zegar co sekundę w trakcie egzaminu; po czasie kończy się sam.
  useEffect(() => {
    if (examEnd === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [examEnd]);
  // P4.3: ogłoszenie pozostałego czasu co 5 minut (i na ostatnią minutę) — region niżej, przy zegarze.
  const [examAnnounce, setExamAnnounce] = useState("");
  // Komunikat dla czytnika zmienia się z zegarem — korekta w renderze, nie setState w efekcie.
  const examA = examEnd === null ? null : examAnnouncement(Math.max(0, Math.ceil((examEnd - now) / 1000)));
  if (examA && examA !== examAnnounce) setExamAnnounce(examA);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- akcja wywołana zmianą (koniec egzaminu, start rundy dla nowego zakresu)
    if (examEnd !== null && now >= examEnd) finishExam();
  }, [now, examEnd, finishExam]);

  // Zakres ustawiony spoza panelu (przycisk „Ćwicz” na tablicy) od razu startuje rundę.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- akcja wywołana zmianą (koniec egzaminu, start rundy dla nowego zakresu)
    if (scope.kind !== "all") start(scope);
    // Tylko przy zmianie zakresu — nie przy każdej zmianie postępu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope.kind === "topic" ? scope.topic : scope.kind]);

  const current = round?.[index] ?? null;
  const picked = round ? answers[index] : null;
  const grade = current ? (grades[current.id] ?? (picked === current.correct)) : false;

  const answer = useCallback((choice: number) => {
    if (!round || answers[index] !== null) return;
    haptic(choice === round[index].correct ? "success" : "warn");
    setAnswers((prev) => prev.map((a, i) => (i === index ? choice : a)));
  }, [round, answers, index]);

  /** Wyniki (po ocenie „Od nowa / Dobrze”) pytań do `upTo` włącznie, na które odpowiedziano i których jeszcze nie zapisano. */
  const unsavedResults = useCallback((upTo: number) => {
    if (!round) return [];
    const out: { id: string; ok: boolean }[] = [];
    round.forEach((q, i) => {
      if (i > upTo || answers[i] === null || saved.current.has(q.id)) return;
      out.push({ id: q.id, ok: grades[q.id] ?? (answers[i] === q.correct) });
    });
    return out;
  }, [round, answers, grades]);

  /** Zapisuje odpowiedzi do pytania `upTo` włącznie (przejście dalej, przerwanie rundy) — egzamin niczego nie zapisuje. */
  const flushAnswers = useCallback((upTo: number) => {
    if (examEnd !== null) return;
    const results = unsavedResults(upTo);
    if (!results.length) return;
    recordAnswers(results);
    for (const r of results) saved.current.add(r.id);
  }, [examEnd, unsavedResults]);

  const next = useCallback(() => {
    if (!round) return;
    if (index < round.length - 1) { flushAnswers(index); setIndex(index + 1); return; }
    if (examEnd !== null) { finishExam(); return; }
    const correct = scoreRound(round, answers);
    const missed = missedTopics(round, answers);
    const { demoted, streak, streakGrew } = recordRound(correct, round.length, missed, unsavedResults(round.length - 1));
    saved.current = new Set(round.map((q) => q.id));
    setResult({ correct, missed, demoted, streak, streakGrew });
    if (streakGrew && streak > 1) haptic("success");
    if (demoted.length) toast(`Wróciło do nauki: ${demoted.map(topicTitle).join(", ")}`);
  }, [round, index, answers, examEnd, finishExam, flushAnswers, unsavedResults]);

  // Klawiatura: A–D / 1–4 wybiera odpowiedź, Enter idzie dalej.
  useEffect(() => {
    if (!current || result) return;
    const flash = isFlash(current);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      const i = "abcd".indexOf(k) >= 0 ? "abcd".indexOf(k) : "1234".indexOf(k);
      if (!flash && i >= 0 && i < current.options.length && k.length === 1) { e.preventDefault(); answer(i); }
      else if (e.key === "Enter" && picked !== null) { e.preventDefault(); next(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, result, picked, answer, next]);

  // Fokus po odpowiedzi: przycisk odpowiedzi znika (disabled), więc fokus przechodzi na „Dalej”;
  // po „Dalej” na nagłówek nowego pytania, żeby czytnik i klawiatura nie wracały na początek strony.
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  // Objaśnienie i ocena powtórki lądują pod przyklejonym „Dalej” (telefon) — po odpowiedzi przewijamy do nich,
  // a `scroll-mb` zostawia miejsce na „Dalej” i dolny pasek. Bez tego trzeba było przewijać po każdej odpowiedzi.
  const explainRef = useRef<HTMLParagraphElement>(null);
  const gradeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked === null) return;
    nextBtnRef.current?.focus({ preventScroll: true });
    (gradeRef.current ?? explainRef.current)?.scrollIntoView({ block: "nearest", behavior: smoothBehavior() });
  }, [picked]);
  useEffect(() => {
    const el = questionRef.current;
    if (!el || picked !== null) return;
    el.focus({ preventScroll: index === 0 });
    // Początek rundy: przycisk startu stał niżej niż pytanie, więc na telefonie odpowiedzi zostawały pod ekranem.
    if (index === 0) el.scrollIntoView({ block: window.matchMedia("(width < 40rem)").matches ? "start" : "nearest", behavior: smoothBehavior() });
  }, [index, round]); // eslint-disable-line react-hooks/exhaustive-deps -- fokus na początku rundy i przy przejściu do następnego pytania, nie przy wyborze odpowiedzi

  if (examDone && round) {
    const weak = weakTopicsOf(examDone.byTopic);
    return (
      <ExamResult
        correct={examDone.correct}
        total={examDone.total}
        minutes={Math.max(1, Math.round(examDone.seconds / 60))}
        byTopic={examDone.byTopic}
        topicName={topicName}
        hasWeak={weak.length > 0}
        onWeak={() => start({ kind: "topics", topics: weak })}
        onClose={() => { setExamDone(null); setRound(null); }}
      />
    );
  }

  if (result && round) {
    // Pytania ocenione jako „Powtórz jutro” (albo z błędną odpowiedzią) wracają następnego dnia.
    const again = round.filter((q, i) => !(grades[q.id] ?? (answers[i] === q.correct))).length;
    return (
      <QuizResult
        correct={result.correct}
        total={round.length}
        again={again}
        missedTopics={result.missed.map(topicName)}
        streak={result.streak}
        streakGrew={result.streakGrew}
        missedCount={Object.keys(study.missed).length}
        due={due.length}
        scopeKind={scope.kind}
        nextDue={nextDue}
        onAgain={() => start(scope)}
        onMissed={() => onScopeChange?.({ kind: "missed" })}
        onDue={() => onScopeChange?.({ kind: "due" })}
        onAll={() => { onScopeChange?.({ kind: "all" }); setRound(null); setResult(null); }}
      />
    );
  }

  if (!round || !current) {
    const ownQuestions = study.custom.filter((e) => e.kind === "question").length;
    const last = study.exams?.[study.exams.length - 1];
    const pool = examPoolSize(lists.questions, lists.checklist);
    const streak = activeStreak(study);
    return (
      <>
        <QuizStart
          roundSize={ROUND_SIZE}
          due={due.length}
          fresh={fresh.length}
          perDay={perDay}
          onPerDay={(n) => newPerDayStore.set(n)}
          nextDue={nextDue}
          firstRun={study.rounds === 0 && due.length === 0 && !nextDue}
          missed={Object.keys(study.missed).length}
          ownQuestions={ownQuestions}
          stats={study.bestPercent !== null ? `Najlepszy wynik: ${study.bestPercent}% · rund: ${study.rounds}${streak > 1 ? ` · seria: ${streakLabel(streak)}` : ""}` : null}
          lastExam={last ? `${last.correct}/${last.total}` : null}
          examPoolShort={pool < EXAM_SIZE ? `W puli jest tylko ${pool} pytań — egzamin będzie krótszy niż ${EXAM_SIZE}.` : null}
          onStart={() => start({ kind: "all" })}
          onDue={() => onScopeChange?.({ kind: "due" })}
          onExam={startExam}
          onMissed={() => onScopeChange?.({ kind: "missed" })}
          onOwn={() => setOwnOpen(true)}
        />
        <CustomQuestionsDialog
          open={ownOpen}
          onOpenChange={setOwnOpen}
          extra={<OwnTopics topics={ownTopics} onPractice={(topic) => { setOwnOpen(false); start({ kind: "topic", topic }); }} />}
        />
      </>
    );
  }

  const examMode = examEnd !== null;
  // NA2: pomyłki łącznie z tą odpowiedzią (karta zapisuje się dopiero przy „Dalej”).
  const lapses = (study.review[current.id]?.lapses ?? 0) + (picked !== null && !grade ? 1 : 0);
  return (
    <QuizRound
      round={round}
      index={index}
      picked={picked}
      answers={answers}
      examMode={examMode}
      secondsLeft={examMode ? Math.max(0, Math.ceil((examEnd - now) / 1000)) : 0}
      examAnnounce={examAnnounce}
      label={`${scope.kind === "missed" ? "Powtórka błędów · " : scope.kind === "due" ? "Na dziś · " : ""}${ownTopicTitle(study.custom, current.topic) ?? topicName(current.topic)}`}
      grade={grade}
      leech={!examMode && lapses >= LEECH_LAPSES ? { lapses, topic: current.topic } : null}
      onAnswer={answer}
      onGrade={(ok) => setGrades((g) => ({ ...g, [current.id]: ok }))}
      onNext={next}
      onAbort={() => { flushAnswers(round.length - 1); setRound(null); setResult(null); setExamEnd(null); }}
      nextRef={nextBtnRef}
      questionRef={questionRef}
      explainRef={explainRef}
      gradeRef={gradeRef}
    />
  );
}
