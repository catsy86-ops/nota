import { breakOffset, shiftSpan } from "@/lib/shifts/time";
import { isWorkType, type DayShiftType } from "@/lib/shifts/model";

/**
 * Oś godzin dnia — czysta logika (zakres godzin, paski zmiany w każdej godzinie).
 * Minuty liczone od północy dnia wybranego w kalendarzu.
 */

/** Odcinek dnia: praca albo przerwa w zmianie. */
export interface TimelinePiece {
  from: number;
  to: number;
  work: boolean;
  /** Kolor drugiej zmiany dnia; brak = kolor, który daje widok. */
  color?: string;
}

const DAY_MIN = 24 * 60;

/** Domyślny zakres osi, gdy dzień nie ma ani zmiany, ani terminów poza nim. */
const DEFAULT_HOUR_FROM = 7;
const DEFAULT_HOUR_TO = 21;

/**
 * Odcinki zmiany: praca i przerwa (jeśli ma godzinę w zakresie zmiany).
 * Urlop/nieobecność nie ma godzin — zwraca pustą listę. Zmiana przez północ
 * kończy się o północy: część po 24:00 nie mieści się na osi tego dnia. Druga zmiana dnia ma we własnym kolorze swoje odcinki.
 */
export function shiftPieces(shift: DayShiftType | undefined): TimelinePiece[] {
  const second = shift?.second;
  if (second) return [...shiftPieces({ ...shift, second: undefined }), ...shiftPieces(second).map((p) => ({ ...p, color: second.color }))];
  if (!shift || !isWorkType(shift)) return [];
  const span = shiftSpan(shift);
  if (!span) return [];
  const off = breakOffset(shift);
  if (off === null) return [{ from: span.from, to: span.to, work: true }];
  const breakFrom = span.from + off;
  const breakTo = breakFrom + shift.breakMin;
  return [
    { from: span.from, to: breakFrom, work: true },
    { from: breakFrom, to: breakTo, work: false },
    { from: breakTo, to: span.to, work: true },
  ];
}

/**
 * Część zmiany z dnia poprzedniego, która wchodzi w ten dzień po północy (K2.7): nocka 22–6 rysuje się
 * na obu dniach — 22–24 wieczorem, 0–6 rano. Minuty przesunięte do doby tego dnia.
 */
export function carryPieces(prevShift: DayShiftType | undefined): TimelinePiece[] {
  return shiftPieces(prevShift)
    .filter((p) => p.to > DAY_MIN)
    .map((p) => ({ ...p, from: Math.max(0, p.from - DAY_MIN), to: p.to - DAY_MIN }));
}

/** Godzina HH:MM dla minut liczonych od północy (także po 24:00 — wtedy wraca na początek doby). */
export function clockOf(minutes: number): string {
  const m = ((minutes % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Zakres godzin do narysowania: od `DEFAULT_HOUR_FROM` albo wcześniej, jeśli coś
 * zaczyna się przed nim; do `DEFAULT_HOUR_TO` albo dalej, jeśli coś kończy się
 * po nim. Zwraca [from, to) w pełnych godzinach, w granicach doby.
 */
export function timelineHours(pieces: TimelinePiece[], minutesOfTerms: number[]): { from: number; to: number } {
  let from = DEFAULT_HOUR_FROM;
  let to = DEFAULT_HOUR_TO;
  for (const p of pieces) {
    from = Math.min(from, Math.floor(p.from / 60));
    to = Math.max(to, Math.ceil(p.to / 60));
  }
  for (const m of minutesOfTerms) {
    from = Math.min(from, Math.floor(m / 60));
    to = Math.max(to, Math.floor(m / 60) + 1);
  }
  return { from: Math.max(0, from), to: Math.min(24, to) };
}

/** Początek terminu i każda następna godzina, w którą wchodzi (do północy): z tych minut liczy się zakres osi i zajęte godziny. */
export function coveredMinutes(start: number, duration = 0): number[] {
  const out = [start];
  for (let m = (Math.floor(start / 60) + 1) * 60; m < Math.min(DAY_MIN, start + duration); m += 60) out.push(m);
  return out;
}

/** Pasek „cały dzień”: do trzech terminów widać wszystkie, przy większej liczbie dwa i „+N”. */
export function foldAllDay<T>(items: readonly T[], open: boolean): { shown: readonly T[]; hidden: number } {
  if (items.length <= 3) return { shown: items, hidden: 0 };
  return { shown: open ? items : items.slice(0, 2), hidden: items.length - 2 };
}

/** Od ilu pustych godzin z rzędu oś zwija je do jednego wiersza. Krótsza przerwa zostaje rozpisana. */
export const MIN_FREE_HOURS = 3;

/** Wiersz osi: jedna godzina albo zwinięty pusty odcinek [from, to) w pełnych godzinach. */
export type AxisRow = { kind: "hour"; hour: number } | { kind: "free"; from: number; to: number };

/**
 * Wiersze osi dnia (2.7): długi odcinek bez zmiany i terminów to jeden wiersz „10:00–17:00 wolne”.
 * Godzina zmiany (także jej przerwy) nie jest wolna. Bieżąca godzina (`nowMin`, −1 = inny dzień)
 * zawsze ma własny wiersz, bo na nim stoi linia „teraz”.
 */
export function axisRows(range: { from: number; to: number }, pieces: TimelinePiece[], minutesOfTerms: number[], nowMin = -1): AxisRow[] {
  const busy = new Set(minutesOfTerms.map((m) => Math.floor(m / 60)));
  if (nowMin >= 0) busy.add(Math.floor(nowMin / 60));
  const isFree = (h: number) => !busy.has(h) && !pieces.some((p) => p.from < (h + 1) * 60 && p.to > h * 60);
  const rows: AxisRow[] = [];
  let h = range.from;
  while (h < range.to) {
    let end = h;
    while (end < range.to && isFree(end)) end++;
    if (end - h >= MIN_FREE_HOURS) {
      rows.push({ kind: "free", from: h, to: end });
      h = end;
    } else {
      rows.push({ kind: "hour", hour: h });
      h++;
    }
  }
  return rows;
}

/**
 * Tło wiersza godziny `hour`: gradient z twardymi przejściami, który rysuje odcinki
 * zmiany tylko na tyle, na ile wchodzą w tę godzinę (np. 14:30 → połowa wiersza).
 * `undefined`, gdy w tej godzinie nic nie ma.
 */
export function hourBackground(pieces: TimelinePiece[], hour: number, color: string): string | undefined {
  const base = hour * 60;
  const parts: { a: number; b: number; css: string }[] = [];
  for (const p of pieces) {
    const a = Math.max(p.from, base) - base;
    const b = Math.min(p.to, base + 60) - base;
    if (b <= a) continue;
    const own = p.color ?? color;
    const css = p.work ? own : `color-mix(in srgb, ${own} 30%, transparent)`;
    parts.push({ a, b, css });
  }
  if (!parts.length) return undefined;
  parts.sort((x, y) => x.a - y.a);
  const stops: string[] = [];
  for (const { a, b, css } of parts) {
    const pa = (a / 60) * 100;
    const pb = (b / 60) * 100;
    stops.push(`transparent ${pa}%`, `${css} ${pa}%`, `${css} ${pb}%`, `transparent ${pb}%`);
  }
  return `linear-gradient(to bottom, ${stops.join(", ")})`;
}

/** Minuty od północy czasu lokalnego (dla terminu). */
export function minutesOfDay(at: number): number {
  const d = new Date(at);
  return d.getHours() * 60 + d.getMinutes();
}
