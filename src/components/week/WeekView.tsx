import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Briefcase, ChevronLeft, ChevronRight, HardHat, StickyNote, Truck, Wrench, type LucideIcon } from "lucide-react";
import type { Note } from "@/hooks/useNotes";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { ViewSkeleton } from "@/components/ViewSkeleton";
import { useNow } from "@/lib/dayClock";
import { timeHm, weekdayLong } from "@/lib/dateFormat";
import { isViewShown, useHiddenViews } from "@/lib/hiddenViews";
import { pluralPl } from "@/lib/plural";
import { expandOccurrences, groupByDay, type Occurrence } from "@/lib/reminderOccurrences";
import { formatDuration, holidayName, shiftInk, useShifts, useShiftsReady } from "@/lib/shifts";
import { useStudyReady } from "@/lib/study/data";
import { useJobs } from "@/lib/study/jobsStore";
import { siteCardUrl } from "@/lib/study/siteLink";
import { useStudyJournal, useStudySites } from "@/lib/study/store";
import { weekPlan, type WeekDay } from "@/lib/study/weekPlan";
import { cn } from "@/lib/utils";
import { addDaysToKey, formatDayKey, parseDayKey, startOfWeekKey, weekRangeLabel } from "@/lib/week";

/** Tyle terminów w dniu; resztę pokazuje Kalendarz pod „+N”. */
const MAX_TERMS = 5;

const DELIVERY: [string, string, string] = ["dostawa", "dostawy", "dostaw"];
const SERVICE: [string, string, string] = ["serwis", "serwisy", "serwisów"];

/**
 * „Ten tydzień”: zmiany, terminy, zlecenia, dostawy i budowy z godzinami, dzień po dniu (`weekPlan`).
 * Tylko odczyt: dzień otwiera Kalendarz, termin notatkę, a budowa swoją kartę. Pod spodem `Index` zostawia listę notatek.
 */
export function WeekView({ notes, onOpenNote }: { notes: Note[]; onOpenNote: (id: string) => void }) {
  const navigate = useNavigate();
  const shiftsReady = useShiftsReady();
  const studyReady = useStudyReady();
  const shifts = useShifts();
  const journal = useStudyJournal();
  const sites = useStudySites();
  const jobs = useJobs();
  const hidden = useHiddenViews();
  const now = useNow();
  const today = formatDayKey(new Date(now));
  // Przesunięcie zamiast daty: po północy w niedzielę „ten tydzień” sam przechodzi na nowy.
  const [offset, setOffset] = useState(0);
  const start = addDaysToKey(startOfWeekKey(today), offset * 7);
  const withWork = isViewShown(hidden, "study");
  const withShifts = isViewShown(hidden, "shifts");

  const plan = useMemo(
    () => weekPlan(start, withShifts ? shifts : { ...shifts, days: {}, second: undefined }, withWork ? { journal, sites, jobs } : null, new Date(now)),
    [start, shifts, withShifts, withWork, journal, sites, jobs, now],
  );
  const terms = useMemo(
    () => groupByDay(expandOccurrences(notes, parseDayKey(start).getTime(), parseDayKey(addDaysToKey(start, 7)).getTime() - 1)),
    [notes, start],
  );
  const titles = useMemo(() => new Map(notes.map((n) => [n.id, n.locked ? "Notatka prywatna" : n.title.trim() || n.content.trim().slice(0, 60) || "bez tytułu"])), [notes]);

  if (!shiftsReady || !studyReady) return <ViewSkeleton view="week" />;

  const totals = [plan.done > 0 && `Przepracowane: ${formatDuration(plan.done)}`, plan.ahead > 0 && `Zaplanowane: ${formatDuration(plan.ahead)}`].filter(Boolean);

  return (
    <section aria-label="Plan tygodnia" data-testid="week-view" className="@container space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0" aria-live="polite">
          <h2 className="font-display text-base font-semibold @lg:text-lg">{weekRangeLabel(start)}</h2>
          {totals.length > 0 && <p className="ui-meta tabular-nums" data-testid="week-totals">{totals.join(" · ")}</p>}
        </div>
        <div className="flex shrink-0 items-center">
          {offset !== 0 && <Button variant="ghost" size="sm" className="coarse:h-11" onClick={() => setOffset(0)}>Ten tydzień</Button>}
          <Button variant="ghost" size="icon" aria-label="Poprzedni tydzień" className="text-muted-foreground coarse:size-11" onClick={() => setOffset((o) => o - 1)}><ChevronLeft className="size-4" /></Button>
          <Button variant="ghost" size="icon" aria-label="Następny tydzień" className="text-muted-foreground coarse:size-11" onClick={() => setOffset((o) => o + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      <ol className="grid gap-2 @4xl:grid-cols-7">
        {plan.days.map((day) => (
          <DayCard key={day.key} day={day} today={today} terms={terms.get(day.key) ?? []} titleOf={(id) => titles.get(id) ?? "bez tytułu"}
            onOpenDay={() => navigate(`/kalendarz?dzien=${day.key}`)} onOpenNote={onOpenNote} onOpenSite={(id) => navigate(siteCardUrl(id))} />
        ))}
      </ol>
    </section>
  );
}

function DayCard({ day, today, terms, titleOf, onOpenDay, onOpenNote, onOpenSite }: {
  day: WeekDay;
  today: string;
  terms: Occurrence[];
  titleOf: (id: string) => string;
  onOpenDay: () => void;
  onOpenNote: (id: string) => void;
  onOpenSite: (id: string) => void;
}) {
  const date = parseDayKey(day.key);
  const isToday = day.key === today;
  const holiday = holidayName(day.key);
  const { shift, second } = day;
  const name = weekdayLong(date);
  return (
    <li data-testid="week-day" data-day={day.key} aria-current={isToday ? "date" : undefined}
      className={cn(cardVariant(), "flex min-w-0 flex-col gap-1 p-2", isToday && "border-primary/60", day.key < today && "bg-muted/30")}>
      <button type="button" onClick={onOpenDay}
        className="pressable flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-control px-1 text-left text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">
        <span className={cn("font-semibold first-letter:uppercase", isToday && "text-primary-ink")}>{name} {date.getDate()}</span>
        {shift && (
          <>
            {/* Czytnik ekranu czyta pełną nazwę zmiany zamiast skrótu ze znaczka. */}
            <span className="sr-only">, {shift.name}</span>
            <span aria-hidden className={cn("rounded-field px-2 font-display text-sm font-bold", !shift.hours && "bg-muted text-muted-foreground")}
              style={shift.hours ? { backgroundColor: shift.color, color: shiftInk(shift.color) } : undefined}>{shift.hours ? shift.short : shift.name}</span>
            {shift.hours && <span className="font-mono text-xs tabular-nums text-muted-foreground">{shift.hours}</span>}
          </>
        )}
        {second && (
          <>
            <span className="sr-only">, {second.name}</span>
            <span aria-hidden className="rounded-field px-2 font-display text-sm font-bold" style={{ backgroundColor: second.color, color: shiftInk(second.color) }}>{second.short}</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{second.hours}</span>
          </>
        )}
        {holiday && <span className="text-xs text-destructive-ink">{holiday}</span>}
        <span className="sr-only">: otwórz w Kalendarzu</span>
      </button>
      {day.note && <Line Icon={StickyNote}><span className="line-clamp-3 whitespace-pre-line">{day.note}</span></Line>}
      {day.jobs.map((j) => <Line key={j.siteId} Icon={Briefcase} onClick={() => onOpenSite(j.siteId)}>{j.time} {j.name}</Line>)}
      {terms.slice(0, MAX_TERMS).map((t) => (
        <Line key={`${t.noteId}-${t.at}`} Icon={Bell} onClick={() => onOpenNote(t.noteId)}>
          <span className="line-clamp-2">{!t.allDay && <span className="tabular-nums">{timeHm(t.at)} </span>}{titleOf(t.noteId)}</span>
        </Line>
      ))}
      {terms.length > MAX_TERMS && <Button variant="ghost" size="sm" className="self-start coarse:h-11" onClick={onOpenDay}>+{terms.length - MAX_TERMS} więcej</Button>}
      {day.deliveries.map((d) => <Line key={d.siteId} Icon={Truck} onClick={() => onOpenSite(d.siteId)}>{counted(d.count, DELIVERY)}: {d.name}</Line>)}
      {day.services.map((s) => <Line key={s.siteId} Icon={Wrench} onClick={() => onOpenSite(s.siteId)}>{counted(s.count, SERVICE)}: {s.name}</Line>)}
      {day.sites.map((s) => (
        <Line key={s.siteId} Icon={HardHat} onClick={() => onOpenSite(s.siteId)}>
          {s.site}{s.minutes === null ? <span className="text-muted-foreground">, godziny bez podziału</span> : s.minutes > 0 && <span className="tabular-nums text-muted-foreground">, {formatDuration(s.minutes)}</span>}
        </Line>
      ))}
    </li>
  );
}

const counted = (n: number, forms: [string, string, string]) => (n === 1 ? forms[0] : `${n} ${pluralPl(n, forms)}`);

/** Wiersz dnia; z `onClick` jest przyciskiem (na dotyku 44 px). */
function Line({ Icon, onClick, children }: { Icon: LucideIcon; onClick?: () => void; children: ReactNode }) {
  const body = <><Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden /><span className="min-w-0 [overflow-wrap:anywhere]">{children}</span></>;
  const cls = "flex w-full items-start gap-2 px-1 text-left text-sm";
  return onClick
    ? <button type="button" onClick={onClick} className={cn(cls, "pressable rounded-control py-0.5 outline-hidden hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 coarse:items-center")}>{body}</button>
    : <p className={cls}>{body}</p>;
}
