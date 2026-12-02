import { dayKey } from "@/lib/reminderOccurrences";
import type { JournalEntry } from "./journalEntry";

/**
 * P4.3 Kalendarz budowy: miesiąc (tydzień od poniedziałku) z liczbą wpisów dnia i znacznikami decyzji, robót dodatkowych
 * i otwartych problemów. Stuknięcie dnia przewija oś dziennika do tego dnia (`data-journal-day`). Czysta funkcja.
 */

export interface CalendarDay {
  /** RRRR-MM-DD — ten sam klucz co dni osi (`groupJournal`). */
  key: string;
  day: number;
  inMonth: boolean;
  count: number;
  decision: boolean;
  extra: boolean;
  problem: boolean;
}

/** Siatka miesiąca `month` (0–11): pełne tygodnie od poniedziałku, dni spoza miesiąca z `inMonth: false`. */
export function monthGrid(year: number, month: number, entries: readonly Pick<JournalEntry, "at" | "kind" | "resolved" | "decidedBy" | "extraWork">[]): CalendarDay[][] {
  const byDay = new Map<string, { count: number; decision: boolean; extra: boolean; problem: boolean }>();
  for (const e of entries) {
    const k = dayKey(e.at);
    const d = byDay.get(k) ?? { count: 0, decision: false, extra: false, problem: false };
    d.count++;
    if (e.decidedBy !== undefined) d.decision = true;
    if (e.extraWork) d.extra = true;
    if (e.kind === "problem" && e.resolved === undefined) d.problem = true;
    byDay.set(k, d);
  }
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
  const weeks: CalendarDay[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
      const key = dayKey(d);
      week.push({ key, day: d.getDate(), inMonth: d.getMonth() === month, ...(byDay.get(key) ?? { count: 0, decision: false, extra: false, problem: false }) });
    }
    if (week.some((d) => d.inMonth)) weeks.push(week);
  }
  return weeks;
}

/** Miesiąc ostatniego wpisu (albo bieżący bez wpisów). */
export function latestMonth(entries: readonly Pick<JournalEntry, "at">[], now: number): { year: number; month: number } {
  const at = entries.reduce((m, e) => Math.max(m, e.at), 0) || now;
  const d = new Date(at);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export const shiftMonth = (m: { year: number; month: number }, by: number) => {
  const d = new Date(m.year, m.month + by, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
};
