import { LEECH_LAPSES } from "@/lib/study/srs";
import { dateTimeDMon } from "@/lib/dateFormat";
import { useMemo } from "react";
import { toast } from "sonner";
import { Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { cn } from "@/lib/utils";
import { pluralPl } from "@/lib/plural";
import { localDayKey } from "@/lib/dayDone";
import { TOPICS, topicTitle } from "@/lib/study/content";
import { activeStreak, columnOf, openProblems, siteDirectoryOf, useStudy, useStudyLists } from "@/lib/study/store";
import { buildExperience, experienceText, type ExperienceCard } from "@/lib/study/experience";
import { accuracyByTopic, daysInLast, entriesByMonth, entriesBySite, hardestQuestions, overallAccuracy, studyDaysGrid } from "@/lib/study/stats";
import { downloadBlob } from "@/lib/downloadBlob";
import { useJobs } from "@/lib/study/jobsStore";
import { entrySiteId } from "@/lib/study/sites";
import { tradePack } from "@/lib/study/trades/registry";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { cardVariant } from "@/components/ui/card";
import { ProgressRing } from "@/components/ui/mini-charts";
import { useNow } from "@/lib/dayClock";
import { useTrackUse } from "@/lib/study/usage";
import { copyFailed } from "@/lib/study/failToast";

const topicName = (id: string) => topicTitle(id) ?? id;
const WEEKDAYS = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

/**
 * Statystyki działu Praca (N4). Wykresy jednoseryjne w jednym odcieniu (`primary`) —
 * wartość zawsze podpisana tekstem obok, więc kolor niczego nie koduje sam i nie trzeba
 * legendy; `title` na każdym znaczniku daje dymek z dokładną liczbą.
 */
export function StudyStatsDialog({ open, onOpenChange, onPractice }: { open: boolean; onOpenChange: (open: boolean) => void; /** Ćwicz prosto z statystyk (§8 D1): zamyka okno i startuje rundę. */ onPractice?: () => void }) {
  useTrackUse("statystyki", open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-sheet overflow-y-auto sm:max-w-2xl" data-testid="study-stats">
        <div className="flex items-start justify-between gap-3 pr-8">
          <div>
            <DialogTitle>Statystyki</DialogTitle>
            <DialogDescription>Wpisy z budowy, a jeśli korzystasz z Nauki, także wyniki quizu.</DialogDescription>
          </div>
          {onPractice && (
            <Button size="sm" onClick={onPractice} className="coarse:h-11 shrink-0">Ćwicz</Button>
          )}
        </div>
        {open && <StatsBody />}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function StatsBody() {
  const study = useStudy();
  const lists = useStudyLists();
  const now = useNow(0);
  const today = localDayKey(new Date(now));
  const jobs = useJobs();
  const pressure = useTradePrefs().on.some((t) => tradePack(t).protocol === "pressure");
  const s = useMemo(() => {
    // H3.6: wpisy z budów szefa i z własnych zleceń liczone osobno.
    const isJob = (e: { site: string }) => jobs.has(entrySiteId(e));
    const overall = overallAccuracy(study.review);
    return {
      overall,
      topics: accuracyByTopic(study.review, lists.questions, TOPICS.map((t) => t.id)).filter((r) => r.percent !== null),
      hardest: hardestQuestions(study.review, 5),
      grid: studyDaysGrid(study.days, today, 12),
      days30: daysInLast(study.days, today, 30),
      months: entriesByMonth(study.journal, now, 6),
      sites: entriesBySite(jobs.size ? study.journal.filter((e) => !isJob(e)) : study.journal, 6),
      jobSites: jobs.size ? entriesBySite(study.journal.filter(isJob), 6) : [],
      card: buildExperience({
        journal: study.journal,
        review: study.review,
        sites: siteDirectoryOf(study),
        doneTopics: TOPICS.filter((t) => columnOf(study, t.id) === "done").map((t) => t.title),
        totalTopics: TOPICS.length,
        pressure,
      }),
    };
  }, [study, today, lists, jobs, now, pressure]);
  const cardText = useMemo(() => experienceText(s.card, today), [s.card, today]);
  const streak = activeStreak(study);
  const usesQuiz = s.overall.seen > 0 || (study.exams?.length ?? 0) > 0 || s.grid.flat().some((c) => c.studied);
  const open = openProblems(study.journal);
  const maxMonth = Math.max(1, ...s.months.map((m) => m.count));
  const maxSite = Math.max(1, ...s.sites.map((r) => r.count), ...s.jobSites.map((r) => r.count));

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="stats-tiles">
        <Tile label="Wpisy z budowy" value={String(study.journal.length)} hint={open > 0 ? `otwarte problemy: ${open}` : "bez otwartych problemów"} />
        {usesQuiz && <>
        <Tile label="Trafność" value={s.overall.percent === null ? "—" : `${s.overall.percent}%`} hint={s.overall.seen > 0 ? `${s.overall.right}/${s.overall.seen} odpowiedzi` : "jeszcze bez rund"} />
        <Tile label="Dni nauki" value={String(s.days30)} hint="w ostatnich 30 dniach" />
        <Tile label="Seria" value={String(streak)} hint={pluralPl(streak, ["dzień z rzędu", "dni z rzędu", "dni z rzędu"])} ring={Math.min(1, streak / STREAK_GOAL)} />
        </>}
      </dl>

      <Section title="Wpisy z budowy per miesiąc" note="Ostatnie 6 miesięcy.">
        <div className="flex h-32 items-end gap-2" data-testid="stats-months">
          {s.months.map((m) => (
            <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${m.month}: ${m.count}`}>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">{m.count}</span>
              <span
                className="w-full max-w-10 rounded-t bg-primary"
                // Zero to linia bazowa 2 px, nie pusty słupek — widać, że miesiąc jest, tylko bez wpisów.
                style={{ height: m.count > 0 ? `${Math.max(6, (m.count / maxMonth) * 100)}%` : "2px", opacity: m.count > 0 ? 1 : 0.35 }}
              />
              <span className="text-xs text-muted-foreground">{m.label}</span>
            </div>
          ))}
        </div>
      </Section>

      {([["Wpisy per budowa", s.sites, "stats-sites"], ["Wpisy per zlecenie własne", s.jobSites, "stats-job-sites"]] as const).map(([title, rows, testId]) => rows.length > 0 && (
        <Section key={testId} title={title}>
          <ul className="space-y-2" data-testid={testId}>
            {rows.map((r) => (
              <BarRow
                key={r.site}
                label={r.site}
                ratio={r.count / maxSite}
                value={String(r.count)}
                detail={r.open > 0 ? `otwarte: ${r.open}` : undefined}
                title={`${r.site}: ${r.count} ${pluralPl(r.count, ["wpis", "wpisy", "wpisów"])}`}
              />
            ))}
          </ul>
        </Section>
      ))}

      {/* U2.13: najpierw budowa; wyniki nauki dopiero, gdy ktoś z niej korzysta. */}
      {usesQuiz && <>
      <Section title="Egzaminy próbne" note="Ostatnie wyniki, najnowszy na górze. Egzamin nie zmienia powtórek ani serii.">
        {study.exams && study.exams.length > 0 ? (
          <ul className="space-y-2" data-testid="stats-exams">
            {[...study.exams].reverse().map((e) => (
              <BarRow
                key={e.id}
                label={dateTimeDMon(new Date(e.at))}
                ratio={e.total > 0 ? e.correct / e.total : 0}
                value={`${e.correct}/${e.total}`}
                detail={`${Math.max(1, Math.round(e.seconds / 60))} min`}
                title={`${e.correct} z ${e.total} dobrze, czas ${Math.max(1, Math.round(e.seconds / 60))} min`}
              />
            ))}
          </ul>
        ) : (
          <Empty>Egzamin próbny z zakładki Quiz pojawi się tutaj.</Empty>
        )}
      </Section>

      <Section title="Trafność per temat" note="Od najsłabszego. Tematy bez odpowiedzi pominięte.">
        {s.topics.length === 0 ? (
          <Empty>Rozwiąż rundę quizu — trafność pojawi się tutaj.</Empty>
        ) : (
          <ul className="space-y-2" data-testid="stats-topics">
            {s.topics.map((r) => (
              <BarRow key={r.topic} label={topicName(r.topic)} ratio={r.percent! / 100} value={`${r.percent}%`} detail={`${r.right}/${r.seen}`} title={`${topicName(r.topic)}: ${r.percent}% (${r.right} z ${r.seen})`} />
            ))}
          </ul>
        )}
      </Section>

      {s.hardest.length > 0 && (
        <Section title="Najtrudniejsze pytania" note="Najwięcej pomyłek — wracają do powtórki następnego dnia po błędzie.">
          <ol className="space-y-1.5 text-sm" data-testid="stats-hardest">
            {s.hardest.map((h) => {
              const q = lists.questions.find((x) => x.id === h.id);
              return (
                <li key={h.id} className="flex items-baseline gap-2">
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{h.lapses}×</span>
                  <span className="min-w-0">{q?.question ?? h.id}{h.lapses >= LEECH_LAPSES && <span className="ui-meta"> · często mylone</span>}</span>
                </li>
              );
            })}
          </ol>
        </Section>
      )}

      <Section title="Dni nauki" note="Ostatnie 12 tygodni — kratka to dzień z co najmniej jedną rundą quizu.">
        <div className="flex gap-1.5" data-testid="stats-days">
          <div className="grid grid-rows-7 gap-[3px] pr-1 text-2xs leading-none text-muted-foreground" aria-hidden>
            {WEEKDAYS.map((d, i) => <span key={d} className={cn("flex h-3.5 items-center sm:h-4", i % 2 === 1 && "invisible")}>{d}</span>)}
          </div>
          <div className="grid grid-flow-col grid-rows-7 gap-[3px] [grid-auto-columns:0.875rem] sm:[grid-auto-columns:1rem]" role="img" aria-label={`Dni nauki w 12 tygodniach: ${s.grid.flat().filter((c) => c.studied).length}`}>
            {s.grid.flat().map((c) => (
              <span
                key={c.key}
                title={c.future ? undefined : `${c.key}${c.studied ? " — nauka" : ""}`}
                data-studied={c.studied || undefined}
                className={cn(
                  "size-3.5 rounded-[3px] sm:size-4",
                  c.future ? "bg-transparent" : c.studied ? "bg-primary" : "bg-muted",
                  // Obwódka: dzień nauki ma wyraźny kontur, pusty dzień ledwo widoczny (§8 W3).
                  !c.future && (c.studied ? "ring-1 ring-primary/70" : "ring-1 ring-border/60"),
                  c.key === today && "ring-1 ring-foreground/40",
                )}
              />
            ))}
          </div>
        </div>
      </Section>
      </>}

      <Section title="Karta doświadczenia" note="Twoja praca w liczbach — do pokazania albo wysłania.">
        <ExperienceRows card={s.card} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => copyCard(cardText)} className="coarse:h-11">
            <Copy className="mr-1.5 size-4" aria-hidden />Kopiuj
          </Button>
          <Button variant="outline" onClick={() => downloadCard(cardText, today)} className="coarse:h-11">
            <Download className="mr-1.5 size-4" aria-hidden />Pobierz .md
          </Button>
        </div>
      </Section>
    </div>
  );
}

/** Podgląd karty doświadczenia: te same liczby co w pliku, czytelne bez Markdownu. */
function ExperienceRows({ card }: { card: ExperienceCard }) {
  const { seen, right, percent } = card.accuracy;
  return (
    <dl className={cn(cardVariant(), "grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-3 text-sm")} data-testid="experience-card">
      <dt className="text-muted-foreground">Budowy</dt>
      <dd>
        <span className="font-mono tabular-nums">{card.sites.length}</span>
        {card.sites.length > 0 && <span className="text-muted-foreground"> · {card.sites.join(", ")}</span>}
      </dd>
      {card.tests !== null && (
        <>
          <dt className="text-muted-foreground">Próby szczelności</dt>
          <dd className="font-mono tabular-nums">
            {card.tests}
            {card.tests > 0 && <span className="font-sans text-muted-foreground"> · pozytywnych: {card.testsOk}</span>}
          </dd>
        </>
      )}
      <dt className="text-muted-foreground">Opanowane tematy</dt>
      <dd>
        <span className="font-mono tabular-nums">{card.doneTopics.length} z {card.totalTopics}</span>
        {card.doneTopics.length > 0 && <span className="block text-xs text-muted-foreground">{card.doneTopics.join(" · ")}</span>}
      </dd>
      <dt className="text-muted-foreground">Trafność quizu</dt>
      <dd className="font-mono tabular-nums">
        {percent === null ? <span className="font-sans text-muted-foreground">jeszcze bez rund</span> : <>{percent}% <span className="font-sans text-muted-foreground">({right} z {seen})</span></>}
      </dd>
    </dl>
  );
}

async function copyCard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Skopiowano kartę doświadczenia");
  } catch {
    copyFailed();
  }
}

/** Plik `.md` z kartą; nazwa z dnia, żeby kolejne stany nie nadpisywały się w pobranych. */
function downloadCard(text: string, today: string) {
  downloadBlob(new Blob([text], { type: "text/markdown;charset=utf-8" }), `karta-doswiadczenia-${today}.md`);
}

/** Cel tygodnia dla pierścienia serii (plan mobile D3): 7 dni z rzędu zapełnia pierścień. */
const STREAK_GOAL = 7;

/**
 * Kafelek z opcjonalnym pierścieniem postępu (0–1). Pierścień jest ozdobą obok liczby, więc
 * `aria-hidden`; wartość i opis czyta tekst kafelka.
 */
function Tile({ label, value, hint, ring }: { label: string; value: string; hint: string; ring?: number }) {
  return (
    <div className={cn(cardVariant(), "px-3 py-2.5")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex items-center justify-between gap-2">
        <span className="num-lg">{value}</span>
        {ring !== undefined && <ProgressRing value={ring} />}
      </dd>
      <dd className="text-2xs text-muted-foreground">{hint}</dd>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5" aria-label={title}>
      <header>
        <h3 className="font-display text-base">{title}</h3>
        {note && <p className="ui-hint">{note}</p>}
      </header>
      {children}
    </section>
  );
}

/** Wiersz poziomego słupka: podpis, tor z wypełnieniem (zaokrąglony koniec), wartość tekstem. */
function BarRow({ label, ratio, value, detail, title }: { label: string; ratio: number; value: string; detail?: string; title: string }) {
  return (
    // Telefon: podpis nad słupkiem (obok zostawałoby kilka liter); od `sm` w jednym wierszu.
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 text-sm sm:grid-cols-[minmax(0,13rem)_1fr_auto]" title={title}>
      <span className="col-span-2 truncate sm:col-span-1">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(ratio > 0 ? 3 : 0, ratio * 100)}%` }} />
      </span>
      <span className="text-right font-mono text-xs tabular-nums">
        {value}{detail && <span className="ml-1.5 text-muted-foreground">{detail}</span>}
      </span>
    </li>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-card border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">{children}</p>;
}
