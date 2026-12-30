import type { Note } from "@/lib/types/note";
import { ruleOf, seriesDay, weekdaysOf, type RepeatRule } from "@/lib/reminderRepeat";
import { durationOf } from "@/lib/reminderDuration";
import { isLeadMinutes, leadPhrase } from "@/lib/reminderLead";

/**
 * Eksport terminów do iCalendar (RFC 5545).
 *
 * Powiadomienia aplikacji działają tylko przy otwartej karcie — plik `.ics`
 * oddaje dostarczanie przypomnień kalendarzowi systemowemu (Google, Apple,
 * Outlook), bez serwera. To jednorazowa kopia, nie synchronizacja: stały `UID`
 * (id notatki) sprawia, że ponowny import aktualizuje wpis zamiast go dublować.
 *
 * Czas jest „pływający” (lokalny, bez `Z` i bez `TZID`): termin ma wypaść
 * o tej samej godzinie ściennej, tak jak w aplikacji — także po zmianie
 * czasu na letni w serii.
 */

const RRULE: Record<string, string> = {
  daily: "FREQ=DAILY",
  weekly: "FREQ=WEEKLY",
  monthly: "FREQ=MONTHLY",
  yearly: "FREQ=YEARLY",
  workdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  biweekly: "FREQ=WEEKLY;INTERVAL=2",
};

/** Termin bez czasu trwania to punkt; kalendarze źle znoszą zdarzenia zerowej długości. */
export const EVENT_MINUTES = 15;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatLocal(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

function formatUtc(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** Linie dłuższe niż 75 bajtów UTF-8 zawijamy (CRLF + spacja), nie tnąc znaków. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // kontynuacja zaczyna się spacją
    if (bytes + b > limit) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

function titleOf(note: Note): string {
  if (note.locked) return "Przypomnienie z notatki prywatnej";
  return note.title.trim() || note.content.trim().split("\n")[0].slice(0, 60) || "Przypomnienie";
}

/**
 * Seria miesięczna od 29.–31.: sam `FREQ=MONTHLY` pominąłby miesiące bez tego dnia,
 * a aplikacja bierze wtedy ostatni dzień miesiąca. „Ostatni z dni 28…N” w każdym
 * miesiącu (`BYSETPOS=-1`) daje dokładnie to samo.
 */
const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/**
 * Reguła RFC 5545 dla rodzaju z notatki. „Wybrane dni” to `BYDAY`, „co N dni” to `INTERVAL`.
 * „Co rok” z 29 lutego (Fala 1, 1.13): sam `FREQ=YEARLY` pomijałby lata niezwykłe albo wypadał 1 marca, a aplikacja bierze
 * 28 lutego. „Ostatni z dni 28–29 lutego” (`BYSETPOS=-1`) daje to samo, jak przy serii miesięcznej.
 */
function rruleFor(rule: RepeatRule, day: number | undefined, month: number | undefined): string {
  if (rule.kind === "weekdays") return `FREQ=WEEKLY;BYDAY=${weekdaysOf(rule).map((d) => BYDAY[d]).join(",")}`;
  if (rule.kind === "nthWeekday") return `FREQ=MONTHLY;BYDAY=${rule.nth ?? 1}${BYDAY[weekdaysOf(rule)[0] ?? 1]}`;
  if (rule.kind === "every") return `FREQ=DAILY;INTERVAL=${Math.max(1, Math.round(rule.every ?? 1))}`;
  if (rule.kind === "yearly" && day === 29 && month === 1) return `${RRULE.yearly};BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1`;
  if (rule.kind !== "monthly" || !day || day <= 28) return RRULE[rule.kind];
  const days = Array.from({ length: day - 27 }, (_, i) => 28 + i).join(",");
  return `${RRULE.monthly};BYMONTHDAY=${days};BYSETPOS=-1`;
}

/** Dzień bez godziny (`VALUE=DATE`) dla terminu „cały dzień”. */
function formatDay(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

/**
 * DTSTART/DTEND/RECURRENCE-ID w typie zgodnym z resztą wydarzenia (K1.2): „cały dzień” to data bez godziny,
 * a termin z godziną — czas lokalny. RFC 5545 wymaga tego samego typu w całej serii.
 */
function timeProp(name: string, ts: number, allDay: boolean): string {
  return allDay ? `${name};VALUE=DATE:${formatDay(ts)}` : `${name}:${formatLocal(ts)}`;
}

/** Koniec wydarzenia całodniowego to następny dzień (wartość wyłączna w RFC 5545). */
function endOfAllDay(ts: number): number {
  const d = new Date(ts);
  d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Seria, którą da się zapisać w `.ics`. „Od wykonania” nie ma znanych dat, więc wychodzi jako jeden termin (T2). */
function exportsSeries(note: Note): boolean {
  const { kind } = ruleOf(note);
  return kind !== "none" && kind !== "afterDone";
}

/** Alarm serii „cały dzień” liczony od północy każdego wystąpienia (data przypięłaby go tylko do pierwszego). */
function dayTrigger(ts: number, lead = 0): string {
  const d = new Date(ts);
  const min = d.getHours() * 60 + d.getMinutes() - lead;
  return `TRIGGER:${min < 0 ? "-" : ""}PT${Math.abs(min)}M`;
}

/** Wydarzenie jednego terminu. `recurrenceId` — wystąpienie serii, które to wydarzenie zmienia (odłożone). */
function vevent(note: Note, now: number, start: number, opts: { allDay: boolean; withSeries: boolean; recurrenceId?: number }): string[] {
  const repeat = ruleOf(note);
  const series = opts.withSeries && exportsSeries(note);
  const duration = durationOf(note);
  const lines = [
    "BEGIN:VEVENT",
    `UID:${note.id}@notatnik`,
    `DTSTAMP:${formatUtc(now)}`,
  ];
  if (opts.recurrenceId !== undefined) lines.push(timeProp("RECURRENCE-ID", opts.recurrenceId, opts.allDay));
  lines.push(
    timeProp("DTSTART", start, opts.allDay),
    timeProp("DTEND", opts.allDay ? endOfAllDay(start) : start + (duration ?? EVENT_MINUTES) * 60_000, opts.allDay),
    `SUMMARY:${escapeText(titleOf(note))}`,
  );
  // Znacznik wybranego czasu: bez niego import nie odróżni 15 minut z wyboru od zastępczych (`icsImport.ts`).
  if (duration) lines.push(`X-NOTATNIK-DURATION:${duration}`);
  if (series) {
    // UNTIL musi mieć ten sam typ co DTSTART (RFC 5545): data dla „cały dzień”, lokalny czas inaczej.
    const untilValue = note.reminderRepeatUntil === undefined
      ? null
      : opts.allDay ? formatDay(note.reminderRepeatUntil) : formatLocal(note.reminderRepeatUntil);
    const until = untilValue ? `;UNTIL=${untilValue}` : "";
    lines.push(`RRULE:${rruleFor(repeat, seriesDay(note), new Date(note.reminderBase ?? note.reminder ?? start).getMonth())}${until}`);
  }
  // Notatka prywatna nie wychodzi z treścią, nawet gdyby projekcja podała ją jawnie (K0.1).
  const body = note.locked ? "" : note.content.trim();
  if (body) lines.push(`DESCRIPTION:${escapeText(body.slice(0, 1000))}`);
  lines.push(
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(titleOf(note))}`,
    // Całodniowy: alarm o godzinie terminu (9:00), a nie w chwili wybicia dnia.
    opts.allDay ? (series ? dayTrigger(start) : `TRIGGER;VALUE=DATE-TIME:${formatLocal(start)}`) : "TRIGGER:PT0M",
    "END:VALARM",
  );
  // T 3.2: wcześniejszy sygnał jako drugi alarm. Odłożone wystąpienie (RECURRENCE-ID) go nie ma, jak w aplikacji.
  if (isLeadMinutes(note.reminderLead) && opts.recurrenceId === undefined) {
    lines.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(`${leadPhrase(note.reminderLead)}: ${titleOf(note)}`)}`,
      // Całodniowy liczy się od 9:00 (termin), nie od północy (DTSTART jako data).
      opts.allDay ? (series ? dayTrigger(start, note.reminderLead) : `TRIGGER;VALUE=DATE-TIME:${formatLocal(start - note.reminderLead * 60_000)}`) : `TRIGGER:-PT${note.reminderLead}M`,
      "END:VALARM",
    );
  }
  lines.push("END:VEVENT");
  return lines;
}

function eventLines(note: Note, now: number): string[] {
  const start = note.reminder!;
  const allDay = note.reminderAllDay === true;
  const base = note.reminderBase;
  const series = exportsSeries(note);
  // Odłożone wystąpienie serii (K1.3): seria zostaje od swojego terminu (`reminderBase`), a to jedno
  // wystąpienie dostaje własne wydarzenie z RECURRENCE-ID — inaczej przesunięcie zmieniłoby całą serię.
  const deferred = series && base !== undefined && base !== start;
  const masterStart = deferred ? base : start;
  const lines = vevent(note, now, masterStart, { allDay, withSeries: true });
  if (deferred) lines.push(...vevent(note, now, start, { allDay, withSeries: false, recurrenceId: base }));
  return lines;
}

/** Notatki warte eksportu: termin w przyszłości, seria, która jeszcze trwa. Bez kosza i bez zakończonych serii (K1.3). */
export function exportableReminders(notes: Note[], now = Date.now()): Note[] {
  return notes.filter((n) => {
    if (n.trashed || n.reminder === null) return false;
    if (!exportsSeries(n)) return n.reminder >= now;
    return n.reminderRepeatUntil === undefined || n.reminderRepeatUntil >= now;
  });
}

export function buildIcs(notes: Note[], now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Notatnik//Przypomnienia//PL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...notes.filter((n) => n.reminder !== null).flatMap((n) => eventLines(n, now)),
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
