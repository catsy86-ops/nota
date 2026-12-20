import { fold } from "./fold";
import { WEEKDAYS } from "./parseNaturalDate";
import type { RepeatRule } from "./reminderRepeat";

/**
 * Powtarzanie z języka naturalnego (Fala 2.8, wzorzec Todoist): „codziennie”, „co tydzień”, „co 2 tygodnie”,
 * „co 3 dni”, „w dni robocze”, „w każdy poniedziałek”, „co pon.”. Czysta funkcja — zwraca regułę i, gdy fraza ma
 * dzień tygodnia, pierwszy termin (najbliższy taki dzień o 9:00; dziś, jeśli ta godzina jeszcze nie minęła).
 * Godzinę i resztę zdania obsługuje wołający (jak przy `parseNaturalDate`); fraza musi być całym tekstem.
 */
export interface ParsedRepeat {
  rule: RepeatRule;
  /** Pierwszy termin, gdy fraza wskazuje dzień tygodnia; bez niego wołający zostaje przy wybranym dniu. */
  date: Date | null;
}

const EVERY_MAX = 365;
const DEFAULT_HOUR = 9;

const FIXED: Record<string, RepeatRule> = {
  "codziennie": { kind: "daily" },
  "co dzien": { kind: "daily" },
  "kazdego dnia": { kind: "daily" },
  "co tydzien": { kind: "weekly" },
  "tygodniowo": { kind: "weekly" },
  "co miesiac": { kind: "monthly" },
  "miesiecznie": { kind: "monthly" },
  "co rok": { kind: "yearly" },
  "co roku": { kind: "yearly" },
  "rocznie": { kind: "yearly" },
  "w dni robocze": { kind: "workdays" },
  "dni robocze": { kind: "workdays" },
  "co dzien roboczy": { kind: "workdays" },
  "codziennie w dni robocze": { kind: "workdays" },
  "w kazdy dzien roboczy": { kind: "workdays" },
};

/** Dopełniacz („każdego wtorku”) — mianownik i biernik ma `WEEKDAYS`. */
const GENITIVE: Record<string, number> = { poniedzialku: 1, wtorku: 2, czwartku: 4, piatku: 5 };

/** Najbliższy dzień tygodnia `weekday` o 9:00; dziś tylko wtedy, gdy ta godzina jeszcze nie minęła. */
function nextWeekday(weekday: number, now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), DEFAULT_HOUR, 0, 0, 0);
  d.setDate(d.getDate() + ((weekday - now.getDay() + 7) % 7));
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 7);
  return d;
}

/** Reguła powtarzania z całego tekstu albo `null`, gdy to nie jest fraza powtarzania. */
export function parseRepeat(input: string, now: Date = new Date()): ParsedRepeat | null {
  const raw = fold(input).replace(/[.,;!]+/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return null;

  const fixed = FIXED[raw];
  if (fixed) return { rule: { ...fixed }, date: null };

  // „co 3 dni”, „co 2 tygodnie”: tygodnie to N × 7 dni, a znane rodzaje (codziennie, co 2 tygodnie) dostają własną nazwę.
  const every = raw.match(/^co (\d+) (?:(dni|dzien)|tygod(?:nie|ni|nia))$/);
  if (every) {
    const n = Number(every[1]) * (every[2] ? 1 : 7);
    if (n < 1 || n > EVERY_MAX) return null;
    return { rule: n === 1 ? { kind: "daily" } : n === 14 ? { kind: "biweekly" } : { kind: "every", every: n }, date: null };
  }

  // „w każdy poniedziałek”, „w każdą środę”, „co pt”, „każdego wtorku” — jeden dzień tygodnia.
  const weekday = raw.match(/^(?:w kazd[aey]|co|kazdego|kazda|kazdy) ([a-z]+)$/);
  const wd = weekday ? (WEEKDAYS[weekday[1]] ?? GENITIVE[weekday[1]]) : undefined;
  if (wd !== undefined) return { rule: { kind: "weekdays", days: [wd] }, date: nextWeekday(wd, now) };
  return null;
}
