import { entryMinutesOn } from "@/lib/shifts";
import { dayShifts, isWorkType, type ShiftData } from "@/lib/shifts/model";
import { dayShiftNotes } from "@/lib/shifts/eveningNudge";
import { todayShiftDone } from "@/lib/shifts/summary";
import { formatDayKey, weekKeys } from "@/lib/week";
import { bookedJobsOn, type Job } from "./jobs";
import type { JournalEntry } from "./journalEntry";
import { dayKeyOf } from "./report";
import { openServiceCalls } from "./service";
import { dueDayValue } from "./shortages";
import { dayHours, entriesByDay, type DaySiteHours } from "./siteHours";
import type { SiteCard } from "./sites";

/**
 * „Ten tydzień” (paczka 4 planu rozwoju działów): siedem dni z Grafiku i z Pracy w jednym zestawieniu. Tylko odczyt —
 * liczy z tego, co już zapisane. Terminy notatek dokłada widok (`expandOccurrences`), bo nie potrzebują Pracy.
 */
export interface WeekDay {
  key: string;
  shift: { name: string; short: string; color: string; hours: string | null; minutes: number } | null;
  /** Druga zmiana dnia; minuty obu są w `shift.minutes`. */
  second?: { name: string; short: string; color: string; hours: string };
  /** Notatka dnia z Grafiku, np. adres. */
  note: string;
  jobs: { siteId: string; name: string; time: string }[];
  /** Dostawy i serwis: budowa i co, po jednym wierszu na budowę. */
  deliveries: { siteId: string; name: string; count: number }[];
  services: { siteId: string; name: string; count: number }[];
  /** Budowy, na których tego dnia coś robiono; `minutes` = `null`, gdy godzin nie rozdzielono. */
  sites: DaySiteHours[];
}

export interface WeekPlan {
  days: WeekDay[];
  /** Minuty dni już przepracowanych (dzisiejszy dopiero po końcu zmiany). */
  done: number;
  /** Minuty zmian, które jeszcze przed nami (także trwająca). */
  ahead: number;
}

interface WorkInput {
  journal: readonly JournalEntry[];
  sites: Readonly<Record<string, SiteCard>>;
  jobs: ReadonlyMap<string, Pick<Job, "status" | "term">>;
}

export function weekPlan(day: string, shifts: ShiftData, work: WorkInput | null, now: Date): WeekPlan {
  const types = new Map(shifts.types.map((t) => [t.id, t]));
  const byDay = work ? entriesByDay(work.journal, dayKeyOf) : null;
  const active = work ? Object.entries(work.sites).filter(([, c]) => c.archived === undefined) : [];
  const today = formatDayKey(now);
  const shiftOver = todayShiftDone(shifts, now);
  let done = 0;
  let ahead = 0;

  const days = weekKeys(day).map((key): WeekDay => {
    const entry = shifts.days[key];
    const all = dayShifts(shifts, types, key);
    const type = all[0]?.type;
    const other = all[1]?.type;
    const working = !!type && isWorkType(type);
    const minutes = all.reduce((sum, s) => sum + (isWorkType(s.type) ? entryMinutesOn(s.type, s.entry, key) : 0), 0);
    const sites = work && byDay ? dayHours(byDay.get(key) ?? [], work.sites, minutes, key, dayKeyOf).sites : [];
    const count = (pick: (c: SiteCard) => number) => active.flatMap(([siteId, c]) => { const n = pick(c); return n > 0 ? [{ siteId, name: c.name, count: n }] : []; });

    // Dzień bez zmiany, ale z godzinami wpisanymi na budowach, też jest przepracowany (jak w raporcie).
    const worked = minutes || sites.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
    if (key < today || (key === today && (shiftOver || !minutes))) done += worked;
    else ahead += minutes;

    return {
      key,
      shift: type ? { name: type.name, short: type.short, color: type.color, hours: working ? `${type.start}–${type.end}` : null, minutes } : null,
      ...(other ? { second: { name: other.name, short: other.short, color: other.color, hours: `${other.start}–${other.end}` } } : {}),
      note: dayShiftNotes(all) || (entry?.note?.trim() ?? ""),
      jobs: work ? bookedJobsOn(key, work.sites, work.jobs) : [],
      deliveries: count((c) => (c.shortages ?? []).filter((s) => s.status === "ordered" && dueDayValue(s.due) === key).length),
      services: count((c) => openServiceCalls(c.service ?? []).filter((s) => s.due === key).length),
      sites,
    };
  });
  return { days, done, ahead };
}
