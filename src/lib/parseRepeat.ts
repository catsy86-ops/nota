import { fold } from "./fold";
import { WEEKDAYS } from "./parseNaturalDate";
import { getNextReminderTime, type RepeatRule } from "./reminderRepeat";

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

/** Skróty tylko dla powtarzania („co pon.”) — `parseNaturalDate` ich nie zna, żeby tytuł zaczynający się od „sob” czy „pon” nie stał się datą. */
const ABBREVIATIONS: Record<string, number> = { pon: 1, sob: 6, niedz: 0 };

/** Liczebniki po złożeniu ogonków: „pierwszy/pierwsza/pierwszą”, „ostatni/ostatnią”. */
const NTH: Record<string, number> = { pierwsz: 1, drug: 2, trzec: 3, czwart: 4, ostatn: -1 };

/** Dzień tygodnia (0 = niedziela) z nazwy po złożeniu ogonków albo `undefined`; tylko własne klucze tabel. */
function weekdayOf(word: string): number | undefined {
  for (const table of [WEEKDAYS, GENITIVE, ABBREVIATIONS]) if (Object.hasOwn(table, word)) return table[word];
  return undefined;
}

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

  // `Object.hasOwn`: tekst użytkownika („constructor”, „valueOf”) nie może trafić w odziedziczone klucze obiektu.
  if (Object.hasOwn(FIXED, raw)) return { rule: { ...FIXED[raw] }, date: null };

  // „co 10 dni od wykonania” — następny termin liczy się od „Gotowe” (T2).
  const after = raw.match(/^co (\d+) (?:dni|dzien) od (?:wykonania|zrobienia)$/);
  if (after) {
    const n = Number(after[1]);
    return n >= 1 && n <= EVERY_MAX ? { rule: { kind: "afterDone", every: n }, date: null } : null;
  }

  // „w pierwszy poniedziałek miesiąca”, „ostatni piątek miesiąca” (T2). Termin: najbliższy taki dzień o 9:00.
  const nth = raw.match(/^(?:w |we |co )?(pierwsz|drug|trzec|czwart|ostatn)(?:y|a|i|ia) ([a-z]+) (?:kazdego )?miesiaca$/);
  const nthDay = nth ? weekdayOf(nth[2]) : undefined;
  if (nth && nthDay !== undefined) {
    const rule: RepeatRule = { kind: "nthWeekday", days: [nthDay], nth: NTH[nth[1]] };
    // Od wczoraj, żeby dzisiejszy dzień też się liczył, jeśli 9:00 jeszcze nie minęła.
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, DEFAULT_HOUR);
    let at = getNextReminderTime(from.getTime(), rule);
    if (at <= now.getTime()) at = getNextReminderTime(at, rule);
    return { rule, date: new Date(at) };
  }

  // „co 3 dni”, „co 2 tygodnie”: tygodnie to N × 7 dni, a znane rodzaje (codziennie, co 2 tygodnie) dostają własną nazwę.
  const every = raw.match(/^co (\d+) (?:(dni|dzien)|tydzien|tygod(?:nie|ni|nia))$/);
  if (every) {
    const n = Number(every[1]) * (every[2] ? 1 : 7);
    if (n < 1 || n > EVERY_MAX) return null;
    return { rule: n === 1 ? { kind: "daily" } : n === 7 ? { kind: "weekly" } : n === 14 ? { kind: "biweekly" } : { kind: "every", every: n }, date: null };
  }

  // „w każdy poniedziałek”, „w każdą środę”, „co pt”, „każdego wtorku” — jeden dzień tygodnia.
  const weekday = raw.match(/^(?:w kazd[aey]|co|kazdego|kazda|kazdy) ([a-z]+)$/);
  const wd = weekday ? weekdayOf(weekday[1]) : undefined;
  if (wd !== undefined) return { rule: { kind: "weekdays", days: [wd] }, date: nextWeekday(wd, now) };
  return null;
}
