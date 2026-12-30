import { isSecondShiftKey, secondShiftKey, type DayEntry } from "./model";
import { addDaysToKey, weekKeys } from "../week";
import { dayDiff } from "./pattern";

/** Przeniesienie zabiera zmianę z dnia źródłowego, kopia ją zostawia. */
export type TransferMode = "move" | "copy";

/**
 * Wpis przeniesiony na inny dzień: rodzaj, notatka i odchylenie. Znaczniki
 * `offSchedule` i `inLieu` opisują konkretny dzień (niedziela, święto, dzień
 * wolny za niedzielę), więc nie jadą razem z wpisem. Godziny sprzed zmiany
 * rodzaju (`hours`) zostają tylko, gdy dzień docelowy jest w przeszłości —
 * przyszły dzień ma liczyć się wg bieżących godzin rodzaju. Godziny wpisane
 * ręcznie (`customHours`) jadą zawsze.
 */
export function transferredEntry(entry: DayEntry, targetKey: string, todayKey: string): DayEntry {
  const out: DayEntry = { type: entry.type };
  if (entry.note) out.note = entry.note;
  if (entry.extraMin) out.extraMin = entry.extraMin;
  // Odbiór nadgodzin to cecha nieobecności: bez niego dzień przestałby odejmować godziny z salda.
  if (entry.timeOff) out.timeOff = entry.timeOff;
  if (entry.timeOff && entry.plannedMin !== undefined) out.plannedMin = entry.plannedMin;
  if (entry.hours && (entry.customHours || targetKey < todayKey)) out.hours = entry.hours;
  if (entry.hours && entry.customHours) out.customHours = true;
  return out;
}

const same = (a: DayEntry | undefined, b: DayEntry): boolean =>
  !!a && a.type === b.type && (a.note ?? "") === (b.note ?? "") && (a.extraMin ?? 0) === (b.extraMin ?? 0)
  && !a.offSchedule && !a.inLieu && a.timeOff === b.timeOff && (b.plannedMin === undefined || a.plannedMin === b.plannedMin) && JSON.stringify(a.hours ?? null) === JSON.stringify(b.hours ?? null) && !!a.customHours === !!b.customHours;

/**
 * Plany niżej biorą dni z `rawDays` (druga zmiana pod `secondShiftKey`) i oddają zmiany pod tymi samymi kluczami. Dzień jedzie
 * w całości: cel dostaje obie zmiany źródła, a jego własna druga znika, gdy źródło ma jedną.
 */
type RawDays = Record<string, DayEntry>;
type DayChanges = Record<string, DayEntry | null>;

/** Zapis dnia `to` wpisami `first` i `second`; `null`, gdy dzień ma już dokładnie to samo. */
function placeDay(days: RawDays, first: DayEntry, second: DayEntry | undefined, to: string, todayKey: string): DayChanges | null {
  const other = secondShiftKey(to);
  const next = transferredEntry(first, to, todayKey);
  const nextSecond = second && transferredEntry(second, to, todayKey);
  if (same(days[to], next) && (nextSecond ? same(days[other], nextSecond) : !days[other])) return null;
  return { [to]: next, ...(nextSecond ? { [other]: nextSecond } : days[other] ? { [other]: null } : {}) };
}

/**
 * Zmiany dni do zapisu przy przeniesieniu/skopiowaniu dnia z `from` na `to`
 * (`null` = wyczyść wpis), albo `null`, gdy nie ma czego robić: ten sam dzień,
 * pusty dzień źródłowy albo kopia na dzień z identycznym wpisem.
 */
export function planTransfer(days: RawDays, from: string, to: string, mode: TransferMode, todayKey: string): DayChanges | null {
  const source = days[from];
  if (!source || from === to) return null;
  const second = days[secondShiftKey(from)];
  const placed = placeDay(days, source, second, to, todayKey);
  if (mode === "copy") return placed;
  return { [from]: null, ...(second ? { [secondShiftKey(from)]: null } : {}), ...(placed ?? { [to]: transferredEntry(source, to, todayKey) }) };
}

/** Wklejenie dnia ze schowka na dzień `to`; `null`, gdy dzień ma już identyczny wpis. */
export function planPaste(days: RawDays, entry: DayEntry, to: string, todayKey: string, second?: DayEntry): DayChanges | null {
  return placeDay(days, entry, second, to, todayKey);
}

export interface WeekCopyPlan {
  /** Wpisy do zapisu. */
  changes: DayChanges;
  /** Ile dni dostanie wpis. */
  copied: number;
  /** Z nich: ile ma już inny wpis, który zostanie zastąpiony. */
  overwritten: number;
}

/**
 * Zamiana dwóch dni jednym zapisem: wpis z `from` ląduje na `to` i odwrotnie. Zwraca `null`,
 * gdy któryś dzień jest pusty albo to ten sam dzień.
 */
export function planSwap(days: RawDays, from: string, to: string, todayKey: string): WeekCopyPlan | null {
  const a = days[from];
  const b = days[to];
  if (!a || !b || from === to) return null;
  const a2 = days[secondShiftKey(from)];
  const b2 = days[secondShiftKey(to)];
  const changes: DayChanges = {
    [to]: transferredEntry(a, to, todayKey),
    [from]: transferredEntry(b, from, todayKey),
    ...(a2 || b2 ? {
      [secondShiftKey(to)]: a2 ? transferredEntry(a2, to, todayKey) : null,
      [secondShiftKey(from)]: b2 ? transferredEntry(b2, from, todayKey) : null,
    } : {}),
  };
  return { changes, copied: 2, overwritten: 2 };
}

/** Kopia dni według par źródło → cel; dni już takie same się pomija. */
function planCopy(days: RawDays, pairs: Iterable<[src: string, dst: string]>, todayKey: string): WeekCopyPlan {
  const changes: DayChanges = {};
  let copied = 0;
  let overwritten = 0;
  for (const [src, dst] of pairs) {
    const placed = placeDay(days, days[src], days[secondShiftKey(src)], dst, todayKey);
    if (!placed) continue;
    copied++;
    if (days[dst]) overwritten++;
    Object.assign(changes, placed);
  }
  return { changes, copied, overwritten };
}

const dayKeysOf = (days: RawDays): string[] => Object.keys(days).filter((k) => !isSecondShiftKey(k));

/**
 * Kopia miesiąca `fromMonth` na `toMonth` (`RRRR-MM`) po dniach tygodnia: pn → pn, z tym samym
 * rzędem tygodnia (przesunięcie o wielokrotność 7 dni). Dzień bez pary w miesiącu docelowym się
 * pomija, a kopia nie nadpisuje dni, które już mają wpis.
 */
export function planMonthCopy(days: RawDays, fromMonth: string, toMonth: string, todayKey: string): WeekCopyPlan {
  // Przesunięcie o najbliższą wielokrotność 7 dni między pierwszymi dniami miesięcy.
  const monthGap = dayDiff(`${fromMonth}-01`, `${toMonth}-01`);
  const shift = Math.round(monthGap / 7) * 7;
  const pairs: [string, string][] = [];
  for (const src of dayKeysOf(days)) {
    if (!src.startsWith(fromMonth)) continue;
    // Trzy kandydaty o tym samym dniu tygodnia; ten, który trafia w miesiąc docelowy.
    const dst = [shift - 7, shift, shift + 7].map((off) => addDaysToKey(src, off)).find((k) => k.startsWith(toMonth));
    if (dst) pairs.push([src, dst]);
  }
  return planCopy(days, pairs, todayKey);
}

/**
 * Kopia zakresu dni `fromKey`…`toKey` (włącznie) na początek `targetKey` — przesunięcie o różnicę
 * początków. Nie nadpisuje po cichu: liczy dni, które już mają wpis (`overwritten`).
 */
export function planRangeCopy(days: RawDays, fromKey: string, toKey: string, targetKey: string, todayKey: string): WeekCopyPlan {
  const offset = dayDiff(fromKey, targetKey);
  const pairs = dayKeysOf(days).filter((k) => k >= fromKey && k <= toKey).map((k): [string, string] => [k, addDaysToKey(k, offset)]);
  return planCopy(days, pairs, todayKey);
}

/**
 * Kopiuje tydzień z dniem `weekOf` o `offsetDays` dni dalej (domyślnie na
 * następny). Dzień pusty w źródle niczego w celu nie czyści — kopiowanie
 * dokłada wpisy, a nie wymazuje tego, co ktoś już zaplanował.
 */
export function planWeekCopy(days: RawDays, weekOf: string, todayKey: string, offsetDays = 7): WeekCopyPlan {
  const pairs = weekKeys(weekOf).filter((k) => days[k]).map((k): [string, string] => [k, addDaysToKey(k, offsetDays)]);
  return planCopy(days, pairs, todayKey);
}

/** Klawisz na dniu w siatce — co robi (czysta funkcja: testowalna bez DOM). */
type DayKeyCommand =
  | { kind: "transfer"; deltaDays: number; mode: TransferMode }
  | { kind: "copyEntry" }
  | { kind: "paste" };

interface KeyLike { key: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }

/**
 * Odpowiednik przeciągania z klawiatury (WCAG 2.5.7): Shift+strzałka przenosi
 * zmianę o dzień (±1 w poziomie, `vertical` w pionie), Alt+Shift+strzałka ją
 * kopiuje; Ctrl/⌘+C bierze wpis dnia do schowka, Ctrl/⌘+V go wkleja.
 */
export function dayKeyCommand(e: KeyLike, vertical: number): DayKeyCommand | null {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === "c") return { kind: "copyEntry" };
    if (k === "v") return { kind: "paste" };
    return null;
  }
  if (!e.shiftKey || e.ctrlKey || e.metaKey) return null;
  const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -vertical, ArrowDown: vertical };
  const deltaDays = deltas[e.key];
  if (!deltaDays) return null;
  return { kind: "transfer", deltaDays, mode: e.altKey ? "copy" : "move" };
}
