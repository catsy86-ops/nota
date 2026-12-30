import { readTextFile } from "./readTextFile";
import type { Note } from "@/lib/types/note";
import { yjsStore } from "@/lib/yjsStore";
import { EVENT_MINUTES } from "@/lib/icsExport";
import { isDurationMinutes } from "@/lib/reminderDuration";
import { DEFAULT_REMINDER_TIME } from "@/lib/reminderTime";
import { endOfDay, getNextReminderTime, repeatUpdate, type RepeatKind, type RepeatRule } from "@/lib/reminderRepeat";

/**
 * Import przypomnień z pliku iCalendar (.ics) — odwrotność eksportu (`icsExport.ts`).
 * Każde VEVENT z czasem startu staje się notatką z terminem. Obsługiwane: DTSTART lokalny (bez `Z`),
 * UTC (`Z`) i całodniowy (`VALUE=DATE`, wtedy 9:00), RRULE `FREQ=DAILY|WEEKLY|MONTHLY|YEARLY` z odstępem, dniami tygodnia
 * i końcem serii, o ile aplikacja ma taką regułę (`parseRepeat`). Seria zaczęta dawniej wchodzi od najbliższego terminu. Jednorazowe terminy w przeszłości i duplikaty (ten sam tytuł i termin) są pomijane.
 */

export interface IcsEvent {
  title: string;
  content: string;
  reminder: number;
  repeat: RepeatKind;
  /** Pełna reguła (`repeat` to jej rodzaj): dni tygodnia, odstęp. */
  rule: RepeatRule;
  /** Koniec serii (`UNTIL`, `COUNT`). */
  until?: number;
  /** Dzień miesiąca serii: 31. zostaje 31., choć najbliższy termin wypada 28 lutego. */
  day?: number;
  /** Surowa reguła RRULE (E3 rozwija wystąpienia w imporcie Grafiku); brak = zdarzenie jednorazowe. */
  rrule?: string;
  allDay: boolean;
  /** Czas trwania w minutach (`DTEND` albo `DURATION`), krótszy niż doba. */
  duration?: number;
}

interface IcsParseResult {
  events: IcsEvent[];
  /** Zdarzenia bez czasu startu albo z niepoprawną datą. */
  skipped: number;
}

/** Odwija linie (RFC 5545: kontynuacja zaczyna się spacją lub tabulatorem). */
function unfold(text: string): string[] {
  return text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

/** Wartość tekstowa: `\n`, `\,`, `\;`, `\` z powrotem na znaki. */
function unescapeText(v: string): string {
  return v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

/** Dane DTSTART: liczba ms (lokalnie albo UTC) i czy to dzień bez godziny. */
function parseStart(line: string): { ms: number; allDay: boolean } | null {
  const idx = line.indexOf(":");
  if (idx < 0) return null;
  const params = line.slice(0, idx).toUpperCase();
  const value = line.slice(idx + 1).trim();
  const date = /^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value);
  if (!date) return null;
  const [, y, mo, d, , hh, mm, ss, z] = date;
  const year = Number(y), month = Number(mo) - 1, day = Number(d);
  if (!hh) {
    // Całodniowy: 9:00 lokalnie, tak jak termin „cały dzień” w aplikacji.
    const [h, m] = DEFAULT_REMINDER_TIME.split(":").map(Number);
    return { ms: new Date(year, month, day, h, m).getTime(), allDay: true };
  }
  const H = Number(hh), M = Number(mm), S = Number(ss ?? 0);
  if (H > 23 || M > 59 || S > 59) return null;
  void params;
  if (z) return { ms: Date.UTC(year, month, day, H, M, S), allDay: false };
  return { ms: new Date(year, month, day, H, M, S).getTime(), allDay: false };
}

/** `DURATION` (RFC 5545) w minutach: „PT1H30M”, „P1DT2H”. */
function parseDuration(value: string): number | undefined {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(value.trim());
  if (!m) return undefined;
  const [w, d, h, min, s] = m.slice(1).map((v) => Number(v ?? 0));
  return ((w * 7 + d) * 24 + h) * 60 + min + s / 60;
}

/**
 * Czas trwania zdarzenia z godziną. Dłuższe niż doba i zerowe zostaje samym początkiem. Własny plik (`@notatnik`) bez
 * znacznika ma 15 minut zastępczo, więc to nie jest wybrany czas.
 */
function eventDuration(ev: Record<string, string>, endLine: string | null, start: { ms: number; allDay: boolean }): number | undefined {
  if (start.allDay) return undefined;
  const end = endLine ? parseStart(endLine) : null;
  const min = end ? (end.allDay ? undefined : (end.ms - start.ms) / 60_000) : ev.DURATION ? parseDuration(ev.DURATION) : undefined;
  const rounded = min === undefined ? undefined : Math.round(min);
  if (!isDurationMinutes(rounded)) return undefined;
  if (rounded === EVENT_MINUTES && ev.UID?.trim().endsWith("@notatnik") && !ev["X-NOTATNIK-DURATION"]) return undefined;
  return rounded;
}

const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const NONE: RepeatRule = { kind: "none" };

/** `BYDAY`: dni tygodnia (0 = niedziela) i numer w miesiącu przy pierwszym („2TU”); `null` = zapis, którego nie znamy. */
export function parseByDay(rrule: string | undefined): { days: number[]; nth?: number } | null {
  const raw = rulePart(rrule, "BYDAY");
  if (!raw) return { days: [] };
  const days: number[] = [];
  let nth: number | undefined;
  for (const item of raw.split(",")) {
    const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(item.trim());
    if (!m) return null;
    days.push(DAY_CODES.indexOf(m[2]));
    if (m[1]) nth = Number(m[1]);
  }
  return { days: [...new Set(days)].sort((x, y) => x - y), ...(nth !== undefined ? { nth } : {}) };
}

/** Część reguły RRULE wielkimi literami, np. `rulePart(r, "FREQ")` → „WEEKLY”. */
export function rulePart(rrule: string | undefined, name: string): string | undefined {
  return rrule?.match(new RegExp(`(?:^|;)\\s*${name}=([^;]+)`, "i"))?.[1].trim().toUpperCase();
}

const chosenDays = (days: number[]): RepeatRule =>
  days.join() === "1,2,3,4,5" ? { kind: "workdays" } : days.length === 7 ? { kind: "daily" } : { kind: "weekdays", days };

/** Reguła aplikacji dla RRULE. Czego nie umiemy powtórzyć dokładnie (np. „co 2 lata”), zostaje jednym terminem. */
function parseRepeat(rrule: string | undefined, start: number): RepeatRule {
  const part = (name: string) => rulePart(rrule, name);
  const freq = part("FREQ");
  const interval = Math.max(1, Number(part("INTERVAL") ?? 1) || 1);
  const by = parseByDay(rrule);
  if (!by) return NONE;
  const { days } = by;
  if (freq === "DAILY") {
    if (days.length > 0) return interval === 1 ? chosenDays(days) : NONE;
    return interval === 1 ? { kind: "daily" } : { kind: "every", every: interval };
  }
  if (freq === "WEEKLY") {
    const startDay = days.length === 0 || (days.length === 1 && days[0] === new Date(start).getDay());
    if (interval === 1) return startDay ? { kind: "weekly" } : chosenDays(days);
    if (!startDay) return NONE;
    return interval === 2 ? { kind: "biweekly" } : { kind: "every", every: interval * 7 };
  }
  if (freq === "MONTHLY") {
    if (interval !== 1) return NONE;
    if (days.length === 0) return { kind: "monthly" };
    const nth = by.nth ?? Number(part("BYSETPOS"));
    return days.length === 1 && [1, 2, 3, 4, -1].includes(nth) ? { kind: "nthWeekday", days, nth } : NONE;
  }
  // Tylko ta sama data co rok. „Co 2 lata” i „czwarty czwartek listopada” nie mają u nas reguły — zostaje jeden termin.
  const sameDate = !part("BYDAY") && !part("BYWEEKNO") && !part("BYYEARDAY") && !part("BYMONTH")?.includes(",");
  return freq === "YEARLY" && interval === 1 && sameDate ? { kind: "yearly" } : NONE;
}

/** Zabezpieczenie pętli: codzienna seria sprzed kilkunastu lat. */
const MAX_STEPS = 5000;

/** Koniec serii (`UNTIL` albo policzony z `COUNT`) i jej pierwszy termin, który jeszcze nie minął; `null` = seria skończona. */
function seriesFrom(rrule: string | undefined, rule: RepeatRule, start: number, now: number): { reminder: number; until?: number } | null {
  const day = new Date(start).getDate();
  const step = (at: number) => getNextReminderTime(at, rule, day);
  const raw = rulePart(rrule, "UNTIL");
  const count = Number(rulePart(rrule, "COUNT"));
  let until: number | undefined;
  const end = raw ? parseStart(`UNTIL:${raw}`) : null;
  if (end) until = endOfDay(new Date(end.ms));
  else if (Number.isInteger(count) && count > 0 && count <= MAX_STEPS) {
    let last = start;
    for (let i = 1; i < count; i++) last = step(last);
    until = endOfDay(new Date(last));
  }
  let reminder = start;
  for (let i = 0; reminder < now && i < MAX_STEPS; i++) reminder = step(reminder);
  if (reminder < now || (until !== undefined && reminder > until)) return null;
  return { reminder, ...(until !== undefined ? { until } : {}) };
}

/** Najwięcej zdarzeń z jednego pliku i długość pól: plik 5 MB nie zrobi 100 tys. notatek (S14 audytu). */
export const ICS_EVENTS_MAX = 2000;
export const ICS_TITLE_MAX = 1000;
export const ICS_CONTENT_MAX = 20_000;

/** Czyta VEVENT-y z tekstu pliku .ics. `now` odcina terminy już minione. */
/** `keepPast` (E3): zdarzenia z przeszłości zostają — import grafiku dotyczy dni, które już minęły. */
export function parseIcs(text: string, now: number = Date.now(), opts: { keepPast?: boolean } = {}): IcsParseResult {
  const events: IcsEvent[] = [];
  let skipped = 0;
  let current: Record<string, string> | null = null;
  let inAlarm = false;
  let startLine: string | null = null;
  let endLine: string | null = null;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") { current = {}; startLine = null; endLine = null; continue; }
    if (line === "END:VEVENT") {
      if (current) {
        const start = startLine ? parseStart(startLine) : null;
        if (!start) skipped++;
        else if (events.length >= ICS_EVENTS_MAX) skipped++;
        else {
          const rule = parseRepeat(current.RRULE, start.ms);
          const series = opts.keepPast ? { reminder: start.ms } : rule.kind === "none" ? (start.ms >= now ? { reminder: start.ms } : null) : seriesFrom(current.RRULE, rule, start.ms, now);
          if (!series) { current = null; continue; }
          const duration = eventDuration(current, endLine, start);
          const title = unescapeText(current.SUMMARY ?? "").trim().slice(0, ICS_TITLE_MAX) || "Przypomnienie z kalendarza";
          events.push({
            title,
            content: unescapeText(current.DESCRIPTION ?? "").slice(0, ICS_CONTENT_MAX),
            ...series,
            repeat: rule.kind,
            rule,
            ...(rule.kind === "monthly" || rule.kind === "yearly" ? { day: new Date(start.ms).getDate() } : {}),
            rrule: current.RRULE,
            allDay: start.allDay,
            ...(duration ? { duration } : {}),
          });
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;
    // Alarm ma własny DESCRIPTION — nie może zastąpić opisu wydarzenia.
    if (/^BEGIN:VALARM/i.test(line)) inAlarm = true;
    if (inAlarm) { if (/^END:VALARM/i.test(line)) inAlarm = false; continue; }
    const name = line.split(/[;:]/)[0].toUpperCase();
    if (name === "DTSTART") { startLine = line; continue; }
    if (name === "DTEND") { endLine = line; continue; }
    const idx = line.indexOf(":");
    if (idx > 0 && ["SUMMARY", "DESCRIPTION", "RRULE", "DURATION", "UID", "X-NOTATNIK-DURATION"].includes(name)) current[name] = line.slice(idx + 1);
  }
  return { events, skipped };
}

/** Zapisuje zdarzenia jako notatki (bez duplikatów: ten sam tytuł i termin). Zwraca liczbę dodanych. */
function importIcsEvents(events: IcsEvent[], existing: readonly Note[]): number {
  const seen = new Set(existing.map((n) => `${n.title}|${n.reminder ?? ""}`));
  let created = 0;
  for (const ev of events) {
    const key = `${ev.title}|${ev.reminder}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const now = Date.now();
    const { reminderRepeat, reminderRule } = repeatUpdate(ev.rule);
    const note: Note = {
      id: crypto.randomUUID(),
      title: ev.title,
      content: ev.content,
      color: "default",
      pinned: false,
      archived: false,
      trashed: false,
      trashedAt: null,
      labels: [],
      reminder: ev.reminder,
      reminderRepeat,
      ...(reminderRule ? { reminderRule } : {}),
      ...(ev.day !== undefined ? { reminderDay: ev.day } : {}),
      ...(ev.until !== undefined ? { reminderRepeatUntil: ev.until } : {}),
      ...(ev.allDay ? { reminderAllDay: true } : {}),
      ...(ev.duration ? { reminderDuration: ev.duration } : {}),
      priority: "none",
      images: [],
      checklist: [],
      folderId: null,
      order: 0,
      createdAt: now,
      updatedAt: now,
    } as Note;
    yjsStore.upsertNote(note);
    created++;
  }
  return created;
}

/** Wczytuje wybrane pliki .ics i zapisuje z nich przypomnienia. Zwraca podsumowanie do komunikatu. */
export async function importIcsFiles(files: File[], existing: readonly Note[]): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  const known = [...existing];
  for (const file of files) {
    const parsed = parseIcs(await readTextFile(file));
    skipped += parsed.skipped;
    const n = importIcsEvents(parsed.events, known);
    created += n;
    // Dopisz do „znanych”, żeby duplikaty między plikami też wypadały (wszystkie zdarzenia pliku, nie tylko pierwsze `n`).
    known.push(...parsed.events.map((ev) => ({ title: ev.title, reminder: ev.reminder }) as unknown as Note));
  }
  return { created, skipped };
}
