import { barFill } from "@/lib/barFill";
import { dateWeekdayLong } from "@/lib/dateFormat";
import { CalendarClock, CalendarRange, ChevronRight, NotebookPen } from "lucide-react";
import type { Note } from "@/hooks/useNotes";
import { Button } from "@/components/ui/button";
import { localDayKey } from "@/lib/dayDone";
import { useShifts, useShiftsReady } from "@/lib/shifts";
import { shiftInk } from "@/lib/shifts/color";
import { dayShifts, isWorkType } from "@/lib/shifts/model";
import { todayShiftDone } from "@/lib/shifts/summary";
import { useShiftNow } from "@/lib/shifts/useShiftNow";
import { finishShiftNow } from "@/lib/shifts/finishNow";
import { dayShiftNotes, readEveningNudgeTime } from "@/lib/shifts/eveningNudge";
import { countRemindersOn, isTomorrowPreviewTime, tomorrowLine } from "@/lib/todayTomorrow";
import { countDueToday } from "@/lib/reminderAgenda";
import { format, formatDistanceStrict } from "date-fns";
import { pl } from "date-fns/locale";
import { CardSkeleton } from "@/components/ViewSkeleton";
import { lazy, Suspense } from "react";

// D1 planu rozwoju: dostawy i serwis na jutro z Pracy — leniwie, jak `StudyDueRows`.
const TomorrowWork = lazy(() => import("@/components/review/TomorrowWork"));
import { cardVariant } from "@/components/ui/card";
import { ProgressRing, WeekBars } from "@/components/ui/mini-charts";
import { weekDayMinutes } from "@/lib/shifts/yearCharts";

/**
 * Pierwsza rzecz w widoku „Dziś”: dzisiejsza zmiana z Grafiku (albo „wolne”), obok skrótów
 * do Grafiku i notatki dnia. Dane z Grafiku są tylko do odczytu — poza „Koniec zmiany teraz” (Dziś 2.1),
 * które zapisuje koniec zmiany tak samo jak karta „Teraz” w Grafiku (`finishShiftNow`).
 * Dziś 3.1: karta jako bohater — data jako nagłówek, duży znaczek w kolorze zmiany, godziny w kroju mono;
 * dzień wolny i nieobecność mają spokojny, szary znaczek.
 * Dziś 2.2: po dzisiejszej zmianie albo wieczorem (od godziny przypomnienia o Grafiku, inaczej od 18:00) wiersz „Jutro: …” → Kalendarz na jutrze.
 */
/**
 * Dziś 2.6: podgląd notatki dnia — pierwsze dwie niepuste linie i licznik odhaczeń. Prywatna notatka nie
 * pokazuje treści (projekcja jest pusta), więc tylko sam fakt istnienia.
 */
function dailyPreview(n: Note): { lines: string[]; done: number; total: number } {
  const lines = n.locked ? [] : n.content.split(String.fromCharCode(10)).map((l) => l.trim()).filter(Boolean).slice(0, 2);
  const items = n.checklist ?? [];
  return { lines, done: items.filter((i) => i.checked).length, total: items.length };
}

export function TodayShiftCard({ onOpenShifts, onDailyNote, dailyNote = null, reminderNotes = [], onOpenTomorrow, onOpenWeek, periodNotes = [], onOpenNote }: {
  onOpenShifts: () => void;
  onDailyNote: () => void;
  /** Notatka dnia, jeśli już jest (dopisz zamiast zakładać). */
  dailyNote?: Note | null;
  /** Notatki z terminami — do licznika jutra (2.2). */
  reminderNotes?: readonly Note[];
  /** Klik w wiersz „Jutro” (Kalendarz na jutrzejszym dniu); bez niego wiersza nie ma. */
  onOpenTomorrow?: () => void;
  /** Klik w pasek godzin tygodnia: „Ten tydzień”. */
  onOpenWeek?: () => void;
  /** N4 planu rozwoju: istniejące notatki tego tygodnia i miesiąca — wiersz linków pod notatką dnia. */
  periodNotes?: readonly { label: string; note: Note }[];
  onOpenNote?: (id: string) => void;
}) {
  const ready = useShiftsReady();
  const data = useShifts();
  const today = new Date();
  const dateLabel = dateWeekdayLong(today);
  const entry = ready ? data.days[localDayKey(today)] : undefined;
  const todayShifts = entry ? dayShifts(data, new Map(data.types.map((t) => [t.id, t])), localDayKey(today)) : [];
  // G2.1: „trwa teraz” albo „za X” liczone jak w karcie Teraz w Grafiku (ten sam zegar i te same zmiany).
  const { now, current, next, ended } = useShiftNow(data);
  // B3: pasek postępu bieżącej zmiany (0–1), liczony z tego samego zegara co napis.
  const progress = current ? Math.min(1, Math.max(0, (now.getTime() - current.start.getTime()) / (current.end.getTime() - current.start.getTime()))) : null;
  const timing = !ready ? null
    : current ? `Trwa teraz, do ${format(current.end, "HH:mm")}`
    : ended ? `Zmiana skończyła się o ${format(ended.end, "HH:mm")}`
    : next ? `Zaczynasz za ${formatDistanceStrict(next.start, now, { locale: pl })}, o ${format(next.start, "HH:mm")}`
    : null;
  const finishable = current ?? ended;
  // W5.3: pasek tygodnia pon–nd; bez pracy w tym tygodniu go nie ma.
  const week = ready ? weekDayMinutes(data, today) : [];
  const weekMinutes = week.reduce((a, b) => a + b, 0);

  // Dziś 1.3: zanim Grafik się wczyta — ten sam szkielet co przy leniwym ładowaniu karty, zamiast napisu.
  if (!ready) return <div aria-busy="true" aria-label="Wczytuję grafik"><CardSkeleton variant="hero" /></div>;

  const t = todayShifts[0]?.type;
  const other = todayShifts[1]?.type;
  const note = dayShiftNotes(todayShifts) || entry?.note?.trim();
  const working = !!t && isWorkType(t);
  // Znaczek: zmiana w swoim kolorze; nieobecność i wolne — spokojnie, w barwach karty.
  const badge = t ? t.short : "—";
  const badgeStyle = working ? { backgroundColor: t!.color, color: shiftInk(t!.color) } : undefined;

  let tomorrow: string | null = null;
  if (onOpenTomorrow && (todayShiftDone(data, now) || isTomorrowPreviewTime(now, readEveningNudgeTime()))) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const terms = countRemindersOn(reminderNotes, d);
    // Bez Grafiku i bez terminów „Jutro: wolne” nic nie mówi — wiersza nie ma.
    if (terms > 0 || Object.keys(data.days).length > 0) tomorrow = tomorrowLine(data.days[localDayKey(d)], data.types, terms, data.second?.[localDayKey(d)]);
  }
  // Dziś 3.6: pusty dzień (bez zmiany i bez terminów) — jedna spokojna karta zamiast kilku pustych sekcji.
  const quiet = !entry && countDueToday([...reminderNotes]) === 0;

  return (
    <section aria-label="Dziś" data-testid="today-card" className={`${cardVariant()} @container p-4 sm:p-5`}>
      <p className="font-display text-base font-semibold first-letter:uppercase text-foreground @lg:text-lg">{dateLabel}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {/* Pusty dzień zapisany „długopisem” zamiast szarego kwadratu z kreską (Faza 3 planu wyglądu, U7). */}
          {!quiet && (
            <span aria-hidden data-testid="today-badge"
              className={`grid size-12 shrink-0 place-items-center rounded-card font-display text-lg font-bold ${working ? "" : "bg-muted text-muted-foreground"}`}
              style={badgeStyle}>
              {badge}
            </span>
          )}
          {other && (
            <span aria-hidden data-testid="today-badge-second" className="grid size-12 shrink-0 place-items-center rounded-card font-display text-lg font-bold"
              style={{ backgroundColor: other.color, color: shiftInk(other.color) }}>
              {other.short}
            </span>
          )}
          <p className="min-w-0 text-sm @lg:text-base" data-testid="today-shift">
            {quiet ? <><span className="-ml-0.5 inline-block -rotate-2 font-display text-xl font-semibold italic text-primary-ink">Wolny dzień.</span> <span className="text-muted-foreground">Nic nie czeka.</span><span className="sr-only"> Dziś nie ma zmiany w grafiku.</span></>
              : !entry ? "Dziś nie ma zmiany w grafiku."
              : !t ? "Zaplanowana zmiana (rodzaj usunięty)."
              // Godziny wpisane na ten dzień wygrywają z godzinami rodzaju (tak jak w Kalendarzu); nieobecność bez godzin.
              : !isWorkType(t) ? <span className="font-semibold">{t.name}</span>
              : <><span className="font-semibold">{t.name}</span>, <span className="font-mono tabular-nums">{t.start}–{t.end}</span></>}
            {other && <> i <span className="font-semibold">{other.name}</span>, <span className="font-mono tabular-nums">{other.start}–{other.end}</span></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Jeden wypełniony przycisk na ekranie (Faza 3 planu wyglądu): w dzień zmiany jej koniec, w wolny — notatka dnia. */}
          {finishable && (
            <Button size="sm" onClick={() => finishShiftNow(finishable)} className="coarse:h-11">
              Koniec zmiany teraz
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onOpenShifts} className="coarse:h-11">
            <CalendarClock className="mr-1.5 size-4" aria-hidden />Grafik
          </Button>
          <Button variant={quiet && !dailyNote && !finishable ? "default" : "outline"} size="sm" onClick={onDailyNote} className="coarse:h-11">
            <NotebookPen className="mr-1.5 size-4" aria-hidden />{dailyNote ? "Dopisz" : "Notatka dnia"}
          </Button>
        </div>
      </div>
      {note && <p className="mt-2 whitespace-pre-line text-sm [overflow-wrap:anywhere]" data-testid="today-shift-note">{note}</p>}
      {timing && <p className="ui-meta mt-2" data-testid="today-timing">{timing}</p>}
      {progress !== null && (
        <div role="progressbar" aria-label="Postęp zmiany" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-transform duration-slow motion-reduce:transition-none" style={{ ...barFill(progress * 100), ...(current?.type?.color ? { backgroundColor: current.type.color } : {}) }} data-testid="today-progress" />
        </div>
      )}
      {weekMinutes > 0 && (
        <Button type="button" variant="ghost" onClick={onOpenWeek} data-testid="today-week"
          className="mt-3 h-auto w-full justify-start gap-3 px-0 py-0 text-left font-normal hover:bg-transparent coarse:min-h-11">
          <span className="ui-meta flex-1">Ten tydzień: <span className="font-semibold text-foreground">{String(Math.round(weekMinutes / 6) / 10).replace(".", ",")} h</span></span>
          <WeekBars values={week} today={(today.getDay() + 6) % 7} />
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      )}
      {dailyNote && (() => {
        const p = dailyPreview(dailyNote);
        return (
          <div className="mt-3 rounded-field bg-muted/40 px-3 py-2 text-sm" data-testid="today-daily-preview">
            {dailyNote.locked ? <p className="text-muted-foreground">Notatka dnia jest w skarbcu.</p> : p.lines.length > 0 ? p.lines.map((l, i) => <p key={i} className="truncate">{l}</p>) : <p className="text-muted-foreground">Notatka dnia jest pusta.</p>}
            {p.total > 0 && <p className="ui-meta mt-1 flex items-center gap-1.5"><ProgressRing value={p.done / p.total} className="size-4" strokeWidth={6} />Odhaczone: {p.done} z {p.total}</p>}
          </div>
        );
      })()}
      {/* Tylko istniejące: kto nie używa notatek okresu, nie dostaje nowego wiersza na Dziś (Faza 3 — mniej naraz). */}
      {onOpenNote && periodNotes.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1" data-testid="today-period-notes">
          {periodNotes.map(({ label, note }) => (
            <Button key={note.id} type="button" variant="ghost" size="sm" onClick={() => onOpenNote(note.id)}
              className="h-auto min-w-0 justify-start gap-1.5 px-1.5 py-1 font-normal text-muted-foreground coarse:min-h-11">
              <CalendarRange className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{label}: <span className="text-foreground">{note.locked ? "w skarbcu" : note.title || "bez tytułu"}</span></span>
            </Button>
          ))}
        </div>
      )}
      {tomorrow && (
        <button type="button" onClick={onOpenTomorrow} data-testid="today-tomorrow"
          className="pressable mt-3 flex w-full items-center justify-between gap-2 rounded-field border-t border-border/50 pt-3 text-left text-sm text-muted-foreground hover:text-foreground coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
          <span className="line-clamp-3 min-w-0 [overflow-wrap:anywhere]">{tomorrow}<Suspense fallback={null}><TomorrowWork /></Suspense></span>
          <ChevronRight className="size-4 shrink-0" aria-hidden />
        </button>
      )}
    </section>
  );
}
