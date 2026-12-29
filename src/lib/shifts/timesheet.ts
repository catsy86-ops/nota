import { csvFixed2 } from "@/lib/format/money";
import { dayType, isWorkType, type ShiftData } from "./model";
import { entryMinutesOn, nightMinutes, parseHm } from "./time";
import { monthSummary } from "./summary";

const pad = (n: number) => String(n).padStart(2, "0");
const hours = (min: number) => csvFixed2(min / 60);
/** Godzina zegarowa z minut od północy; minuty poza dobą zawijają się (zmiana przez północ). */
const clock = (min: number) => { const m = ((min % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

/**
 * Pole CSV w cudzysłowie, gdy zawiera separator, cudzysłów albo koniec linii; chroni też przed formułami arkusza.
 * Sama liczba w tekście („-12,30”) nie jest formułą — zostaje bez apostrofu, żeby arkusz liczył ujemne kwoty.
 */
export function cell(v: string | number): string {
  let s = String(v);
  if (typeof v === "string" && /^\s*[=+\-@＝＋－＠]|^[\t\r]/.test(s) && !/^-\d+(?:[.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface TimesheetDay {
  key: string;
  name: string;
  work: boolean;
  start: string;
  /** Koniec z odchyleniem; `plannedEnd` — z rodzaju zmiany. */
  end: string;
  plannedEnd: string;
  breakMin: number;
  minutes: number;
  nightMinutes: number;
  extraMin: number;
  note: string;
}

/** Dni miesiąca z wpisem, po kolei — wspólne dla karty czasu CSV i wydruku (K4). */
export function timesheetDays(data: ShiftData, year: number, month: number): TimesheetDay[] {
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  const out: TimesheetDay[] = [];
  const last = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= last; d++) {
    const key = `${year}-${pad(month + 1)}-${pad(d)}`;
    const entry = data.days[key];
    const base = entry && typesById.get(entry.type);
    if (!base) continue;
    const t = dayType(base, entry);
    out.push({
      key, name: t.name, work: isWorkType(t), start: t.start, end: clock(parseHm(t.end) + (entry.extraMin ?? 0)), plannedEnd: t.end,
      breakMin: t.breakMin, minutes: entryMinutesOn(t, entry, key), nightMinutes: nightMinutes(t, data.nightFrom, entry.extraMin),
      extraMin: entry.extraMin ?? 0, note: entry.note ?? "",
    });
  }
  return out;
}

/**
 * Karta czasu miesiąca jako CSV (separator `;` i BOM — polski Excel otwiera ją od razu).
 * Dni bez wpisu są pomijane; na końcu wiersze sum z `monthSummary`.
 */
export function buildTimesheetCsv(data: ShiftData, year: number, month: number): string {
  const rows: (string | number)[][] = [["Data", "Zmiana", "Od", "Do", "Do (plan)", "Przerwa (min)", "Godziny", "Z tego noc", "Odchylenie (min)", "Notatka"]];
  for (const d of timesheetDays(data, year, month)) {
    rows.push(d.work
      ? [d.key, d.name, d.start, d.end, d.plannedEnd, d.breakMin, hours(d.minutes), hours(d.nightMinutes), d.extraMin, d.note]
      : [d.key, d.name, "", "", "", "", "", "", "", d.note]);
  }
  const s = monthSummary(data, year, month);
  rows.push([]);
  rows.push(["Przepracowane (h)", hours(s.minutes)]);
  rows.push(["Norma (h)", hours(s.normMinutes)]);
  rows.push(["Nadgodziny (h)", hours(s.overtimeMinutes)]);
  rows.push(["Z tego 100% (h)", hours(s.overtime100Minutes)]);
  rows.push(["Praca w nocy (h)", hours(s.nightMinutes)]);
  rows.push(["Dni nieobecności", s.absenceDays]);
  if (s.earnings > 0) rows.push(["Zarobek brutto (zł)", csvFixed2(s.earnings)]);
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
