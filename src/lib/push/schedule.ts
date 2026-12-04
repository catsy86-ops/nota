import { addDays } from "date-fns";
import { nextOccurrence, ruleOf, type ReminderRepeat, type RepeatRule } from "@/lib/reminderRepeat";
import { eveningNudgeFor } from "@/lib/shifts/eveningNudge";
import { dayType, isWorkType, SHIFT_ALARM_DEFAULT_MIN, type ShiftData, type ShiftType } from "@/lib/shifts/model";
import { shiftSpan } from "@/lib/shifts/time";
import { REMINDER_ORDER_DAYS, REMINDER_PROBLEM_DAYS } from "@/lib/study/reminders";
import { reportDueMinute } from "@/lib/study/reportNudge";
import { entriesPl } from "@/lib/study/journalView";
import { dayKeyOf, shiftKey } from "@/lib/study/report";
import { JOURNAL_REPORT_PARAM, reportParam } from "@/lib/study/reportLink";
import { entrySiteId } from "@/lib/study/sites";
import { siteCardUrl } from "@/lib/study/siteLink";
import { orderLateFrom, type Shortage } from "@/lib/study/shortages";
import type { ServiceCall } from "@/lib/study/service";
import type { SiteHours } from "@/lib/study/siteHours";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { notePath } from "@/lib/viewRoute";
import { isLeadMinutes, leadPhrase } from "@/lib/reminderLead";
import { pushKey } from "./shown";

/**
 * Terminy dla serwera push (`push-server/`): to samo, co strona przypomina timerami przy otwartej
 * aplikacji, policzone z góry na `PUSH_HORIZON_DAYS` dni. Lista jest wysyłana na nowo przy każdej
 * zmianie danych, więc warunki „na teraz” (raport dnia, problem > 3 dni) liczymy z bieżącego stanu.
 * Czysta funkcja — wysyłka w `client.ts`.
 */
export interface PushItem {
  /** Klucz `pushKey` — ten sam liczy strona, żeby nie pokazać terminu drugi raz. */
  key: string;
  at: number;
  title: string;
  body: string;
  url: string;
  /** Przypomnienie jednorazowe: powiadomienie ma „Odłóż 10 min” (seria — tylko „Gotowe”). */
  snooze?: boolean;
}

export const PUSH_HORIZON_DAYS = 14;
/**
 * A3 planu powiadomień: alarmy telefonu sięgają dalej niż Web Push — każdy termin to osobny dokładny alarm, więc
 * „Gotowe”, odłożenie, koniec serii i godziny ciszy działają jak dla 14 dni, a wartownik odzywa się rzadko.
 * Limit poniżej ok. 500 alarmów, które Android pozwala aplikacji mieć naraz.
 */
export const NATIVE_HORIZON_DAYS = 60;
export const NATIVE_MAX_ITEMS = 400;

/**
 * Kategorie przypomnień, które użytkownik może wyłączyć w Ustawieniach. Klucz terminu zaczyna się
 * od prefiksu z `pushKey` (`lib/push/shown.ts`), więc kategoria wynika z samego klucza.
 */
export const PUSH_CATEGORIES = [
  { id: "notatki", label: "Przypomnienia notatek", prefixes: ["n:"] },
  { id: "grafik", label: "Grafik na jutro, alarm przed zmianą i koniec zmiany", prefixes: ["e:", "a:", "s:", "z:"] },
  { id: "raporty", label: "Raport dnia i tygodnia", prefixes: ["rd:", "rw:"] },
  { id: "problemy", label: "Problem w dzienniku budowy", prefixes: ["p:"] },
  { id: "serwis", label: "Serwis dziś i zaległy", prefixes: ["v:"] },
  { id: "zamowienia", label: "Materiał zamówiony, a nie dojechał; dostawa dziś", prefixes: ["o:", "d:"] },
  { id: "proby", label: "Koniec próby szczelności", prefixes: ["t:"] },
  { id: "przerwa", label: "Koniec przerwy w treningu (przy zgaszonym ekranie)", prefixes: ["c:"] },
] as const;
type PushCategoryId = (typeof PUSH_CATEGORIES)[number]["id"];

/** Czy termin należy do kategorii wyłączonej przez użytkownika. */
export function isPushCategoryOff(key: string, off: readonly string[] | undefined): boolean {
  if (!off?.length) return false;
  const cat = categoryOf(key);
  return cat !== null && off.includes(cat);
}
/** Limit serwera (`push-server/core.js`, `LIMITS.items`). */
export const PUSH_MAX_ITEMS = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Przypomnienia „od N dni” nie budzą w nocy: między 21:00 a 7:00 przesuwamy na 7:00. */
const QUIET_FROM = 21;
const QUIET_TO = 7;

export interface PushNote {
  id: string;
  title: string;
  content: string;
  reminder: number | null;
  reminderDay?: number;
  reminderRepeat?: ReminderRepeat;
  /** Reguła z nowszych rodzajów (dni robocze, co N dni…) — bez niej terminy liczyłyby się z zapasowego `reminderRepeat`. */
  reminderRule?: RepeatRule;
  reminderRepeatUntil?: number;
  reminderTime?: number;
  /** Wcześniejszy sygnał (T 3.2) w minutach; odłożone wystąpienie serii (`reminderBase`) go nie ma. */
  reminderLead?: number;
  reminderBase?: number;
  locked?: boolean;
}

interface PushSite {
  id: string;
  name: string;
  archived?: number;
  shortages?: Shortage[];
  service?: ServiceCall[];
  hours?: SiteHours[];
}

interface PushInput {
  now: number;
  notes: readonly PushNote[];
  journal?: readonly JournalEntry[];
  sites?: Readonly<Record<string, PushSite>>;
  shifts?: ShiftData | null;
  /** Godzina wieczornego przypomnienia Grafiku („20:00”) albo `null` — wyłączone. */
  eveningTime?: string | null;
  /** Ostatnie już pokazane przypomnienia (localStorage stron) — tych nie planujemy drugi raz. */
  eveningNudged?: string | null;
  reportNudged?: string | null;
  weekReportNudged?: string | null;
  /** B3.1: trwająca próba szczelności (z szkicu wpisu na tym urządzeniu) — powiadomienie na koniec czasu. */
  pressure?: { startedAt: number; endsAt: number } | null;
  /** C2.6: trwająca przerwa w treningu — tylko przy schowanej aplikacji (`PushScheduleSync`). */
  rest?: { startedAt: number; until: number } | null;
  /** Wyłączone kategorie (`PUSH_CATEGORIES`) — ich terminów nie planujemy wcale, więc nie zajmują limitu. */
  off?: readonly string[];
  /** C1 planu powiadomień: godziny ciszy — terminy z tego okna przychodzą na jego koniec. */
  quiet?: QuietHours | null;
  /** C2 planu powiadomień: godzina porannego podsumowania („07:00”) albo brak — wyłączone. */
  morning?: string | null;
  /** Horyzont i limit listy; domyślnie Web Push (`PUSH_HORIZON_DAYS`, `PUSH_MAX_ITEMS`), APK — `NATIVE_*`. */
  horizonDays?: number;
  maxItems?: number;
}

const horizonOf = (input: PushInput) => input.horizonDays ?? PUSH_HORIZON_DAYS;

/** Godziny ciszy („22:00”–„07:00”); okno może przechodzić przez północ. Ustawienie per urządzenie (`kaczy.push.v1`). */
export interface QuietHours {
  from: string;
  to: string;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Godzina „GG:MM” z `localStorage` (niezaufana); inaczej brak. */
export const cleanTime = (raw: unknown): string | undefined => (typeof raw === "string" && TIME_RE.test(raw) ? raw : undefined);

/** Godziny ciszy z `localStorage` (niezaufane): dwa czasy „GG:MM”, różne od siebie; inaczej brak. */
export function cleanQuietHours(raw: unknown): QuietHours | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { from, to } = raw as Record<string, unknown>;
  return typeof from === "string" && typeof to === "string" && TIME_RE.test(from) && TIME_RE.test(to) && from !== to ? { from, to } : undefined;
}

/** Termin z okna ciszy przesunięty na jego koniec (tego albo następnego dnia); poza oknem — bez zmian. */
export function moveOutOfQuiet(at: number, q: QuietHours): number {
  const d = new Date(at);
  const m = d.getHours() * 60 + d.getMinutes();
  const from = minutesOf(q.from);
  const to = minutesOf(q.to);
  const inside = from < to ? m >= from && m < to : m >= from || m < to;
  if (!inside) return at;
  // Okno przez północ, termin przed północą: koniec ciszy jest następnego dnia.
  const nextDay = from > to && m >= from ? 1 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + nextDay, Math.floor(to / 60), to % 60).getTime();
}

/** Najdłuższy tytuł powiadomienia, jaki przyjmuje serwer (`push-server`). */
export const PUSH_TITLE_MAX = 120;
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";

/** Przesuwa termin z nocy na 7:00 (tego samego albo następnego dnia). */
export function outsideQuietHours(at: number): number {
  const d = new Date(at);
  const h = d.getHours();
  if (h >= QUIET_TO && h < QUIET_FROM) return at;
  const morning = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (h >= QUIET_FROM ? 1 : 0), QUIET_TO);
  return morning.getTime();
}

function noteItems(notes: readonly PushNote[], now: number, end: number): PushItem[] {
  const out: PushItem[] = [];
  for (const n of notes) {
    if (!n.reminder) continue;
    // Notatka prywatna: ani tytułu, ani treści na serwerze.
    const title = n.locked ? "Przypomnienie z notatki prywatnej" : clip(n.title.trim() || firstLine(n.content) || "Przypomnienie", 120);
    const body = n.locked ? "Otwórz notki i odblokuj skarbiec, aby zobaczyć notatkę." : "Przypomnienie z notki";
    const repeat = ruleOf(n).kind;
    const lead = isLeadMinutes(n.reminderLead) ? n.reminderLead : 0;
    let at: number | null = n.reminder;
    let leads = 0;
    // Seria: kolejne terminy też — strona przesuwa `reminder` dopiero, gdy jest otwarta.
    for (let i = 0; at !== null && at <= end && i < SERIES_MAX; i++) {
      if (at > now) out.push({ key: pushKey.note(n.id, at), at, title, body, url: notePath(n.id), snooze: true });
      // T 3.2: osobny wpis przed terminem. Bez „Odłóż” — odkłada się sam termin, nie zapowiedź.
      // Tylko dla najbliższych wystąpień serii (S1 audytu 2): dalsze powstaną przy kolejnym odświeżeniu listy.
      const leadMs = lead > 0 && !(i === 0 && n.reminderBase !== undefined) ? at - lead * 60_000 : null;
      if (leadMs !== null && leadMs > now && leads < LEADS_PER_SERIES) {
        leads++;
        out.push({ key: pushKey.noteLead(n.id, at), at: leadMs, title: clip(`${leadPhrase(lead)}: ${title}`, 120), body, url: notePath(n.id) });
      }
      if (repeat === "none") break;
      at = nextOccurrence(n, at);
    }
  }
  return out;
}

const atMinute = (dayKey: string, minute: number) => {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(minute / 60), minute % 60).getTime();
};

/**
 * Koniec zmiany (G4.1): push o planowanym końcu z akcją „Skończyłem” (SW, `public/sw-notifications.js`).
 * Dzień, który już ma odchylenie od planu (`extraMin`), jest zamknięty — bez przypomnienia.
 */
/**
 * Chwila o godzinie zegarowej `minutes` (od północy) danego dnia. Minuty mogą przekraczać dobę (zmiana nocna). Liczone
 * przez konstruktor `Date`, a nie „północ + minuty·60 000”, bo w dniu zmiany czasu doba ma 23 albo 25 godzin (W7).
 */
function wallClock(day: Date, minutes: number): number {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes).getTime();
}

function shiftEndItems(input: PushInput, now: number): PushItem[] {
  const { shifts } = input;
  if (!shifts) return [];
  const typesById = new Map<string, ShiftType>(shifts.types.map((t) => [t.id, t]));
  const out: PushItem[] = [];
  // Od wczoraj: zmiana nocna zaczęta wczoraj kończy się dziś (D2 audytu); minione końce odsiewa `at <= now`.
  for (let i = -1; i < horizonOf(input); i++) {
    const day = addDays(new Date(now), i);
    const key = dayKeyOf(day.getTime());
    const entry = shifts.days[key];
    const base = entry && typesById.get(entry.type);
    if (!entry || !base || entry.extraMin !== undefined) continue;
    const t = dayType(base, entry);
    if (!isWorkType(t)) continue;
    const span = shiftSpan(t);
    if (!span) continue;
    // `to` może przekroczyć dobę (zmiana nocna): dzień początku plus minuty daje właściwą chwilę.
    const at = wallClock(day, span.to);
    if (at <= now) continue;
    out.push({
      key: pushKey.shiftEnd(key), at,
      title: `Koniec zmiany: ${t.name}`,
      body: "Stuknij „Skończyłem”, żeby zapisać godzinę końca.",
      url: "/grafik",
    });
  }
  return out;
}

/**
 * Alarm przed zmianą (G4.1): push `alarmBeforeMin` minut przed początkiem zmiany tego dnia.
 * Domyślnie godzina (`SHIFT_ALARM_DEFAULT_MIN`), 0 wyłącza. Urlop, dzień wolny i dzień bez godzin nie mają alarmu.
 */
function shiftAlarmItems(input: PushInput, now: number): PushItem[] {
  const { shifts } = input;
  if (!shifts) return [];
  const min = shifts.alarmBeforeMin ?? SHIFT_ALARM_DEFAULT_MIN;
  if (min <= 0) return [];
  const typesById = new Map<string, ShiftType>(shifts.types.map((t) => [t.id, t]));
  const out: PushItem[] = [];
  for (let i = 0; i < horizonOf(input); i++) {
    const day = addDays(new Date(now), i);
    const key = dayKeyOf(day.getTime());
    const entry = shifts.days[key];
    const base = entry && typesById.get(entry.type);
    if (!entry || !base) continue;
    const t = dayType(base, entry);
    if (!isWorkType(t)) continue;
    const span = shiftSpan(t);
    if (!span) continue;
    const start = wallClock(day, span.from);
    const at = start - min * 60_000;
    if (at <= now) continue;
    out.push({
      key: pushKey.shiftAlarm(key), at,
      title: `Zmiana za ${min} min: ${t.name}`,
      body: `${t.start}–${t.end}`,
      url: "/grafik",
    });
  }
  return out;
}

function eveningItems(input: PushInput, now: number): PushItem[] {
  const { shifts, eveningTime } = input;
  if (!shifts || !eveningTime) return [];
  const [h, m] = eveningTime.split(":").map(Number);
  const typesById = new Map<string, ShiftType>(shifts.types.map((t) => [t.id, t]));
  const out: PushItem[] = [];
  for (let i = 0; i < horizonOf(input); i++) {
    const day = addDays(new Date(now), i);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
    if (at <= now) continue;
    const nudge = eveningNudgeFor(new Date(at), eveningTime, input.eveningNudged ?? null, shifts.days, typesById);
    if (nudge) out.push({ key: pushKey.evening(nudge.forKey), at, title: nudge.title, body: nudge.description ?? "Grafik na jutro.", url: "/grafik" });
  }
  // Dziś była zmiana (2.3): wieczorem przypomnij o wpisie w dzienniku i o podziale godzin, jeśli ich brakuje.
  const todayKey = dayKeyOf(now);
  const todayEntry = shifts.days[todayKey];
  const todayBase = todayEntry && typesById.get(todayEntry.type);
  const nowDate = new Date(now);
  const at = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), h, m).getTime();
  if (todayBase && isWorkType(dayType(todayBase, todayEntry)) && at > now) {
    const journalToday = (input.journal ?? []).some((e) => dayKeyOf(e.at) === todayKey);
    const hoursToday = Object.values(input.sites ?? {}).some((c) => c.hours?.some((x) => x.id === todayKey));
    if (!journalToday || !hoursToday) {
      out.push({
        key: pushKey.shiftCheck(todayKey), at,
        title: journalToday ? "Dziś zmiana: podziel godziny między budowy" : "Dziś zmiana: brak wpisu w dzienniku",
        body: "Zapisz, co zrobiono, i ile godzin na której budowie — zanim dzień się skończy.",
        url: "/praca",
      });
    }
  }
  return out;
}

const sitesPl = (n: number) => (n > 1 ? ` na ${n} budowach` : "");

/** Raport dnia (dziś po zmianie) i tygodnia (w piątek po zmianie) — z wpisów, które już są. */
function reportItems(input: PushInput, now: number): PushItem[] {
  const journal = input.journal ?? [];
  const out: PushItem[] = [];
  const today = dayKeyOf(now);
  const siteCount = (list: readonly JournalEntry[]) => new Set(list.map((e) => entrySiteId(e))).size;

  const nowDate = new Date(now);
  const back = (nowDate.getDay() + 6) % 7;
  const monday = dayKeyOf(new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - back).getTime());
  const friday = shiftKey(monday, 4);
  let weekAt: number | null = null;
  if (input.weekReportNudged !== monday && friday >= today) {
    const at = atMinute(friday, reportDueMinute(input.shifts, friday));
    const from = shiftKey(friday, -6);
    const week = journal.filter((e) => { const k = dayKeyOf(e.at); return k >= from && k <= friday; });
    if (at > now && week.length > 0) {
      weekAt = at;
      out.push({
        key: pushKey.reportWeek(monday), at, title: "Raport tygodnia gotowy",
        body: `${entriesPl(week.length)} z 7 dni${sitesPl(siteCount(week))} — wyślij szefowi jednym stuknięciem.`,
        url: `/praca?${JOURNAL_REPORT_PARAM}=${reportParam({ range: "week", allSites: siteCount(week) > 1 })}`,
      });
    }
  }

  if (input.reportNudged !== today) {
    const at = atMinute(today, reportDueMinute(input.shifts, today));
    const day = journal.filter((e) => dayKeyOf(e.at) === today);
    // Piątek: raport tygodnia obejmuje dzisiejsze wpisy — dziennego wtedy nie wysyłamy.
    if (at > now && day.length > 0 && weekAt !== at) {
      out.push({
        key: pushKey.reportDay(today), at, title: "Raport dnia gotowy",
        body: `${entriesPl(day.length)} z dziś${sitesPl(siteCount(day))} — wyślij szefowi jednym stuknięciem.`,
        url: `/praca?${JOURNAL_REPORT_PARAM}=${reportParam({ range: "day", allSites: siteCount(day) > 1, endDay: true })}`,
      });
    }
  }
  return out;
}

/** Problemy otwarte i materiał zamówiony bez dostawy — w chwili, gdy minie próg z `reminders.ts`. */
function studyItems(input: PushInput, now: number, end: number): PushItem[] {
  const out: PushItem[] = [];
  const run = input.pressure;
  if (run && run.endsAt > now && run.endsAt <= end) {
    // Bez godzin ciszy: koniec próby to umówiony moment, nie przypomnienie.
    out.push({ key: pushKey.pressure(run.startedAt), at: run.endsAt, title: "Próba szczelności: czas minął", body: "Odczytaj manometr i wpisz ciśnienie końcowe.", url: "/praca" });
  }
  const rest = input.rest;
  if (rest && rest.until > now && rest.until <= end) {
    out.push({ key: pushKey.rest(rest.startedAt), at: rest.until, title: "Koniec przerwy", body: "Czas na następną serię.", url: "/cwiczenia" });
  }
  for (const e of input.journal ?? []) {
    if (e.kind !== "problem" || e.resolved !== undefined) continue;
    const at = outsideQuietHours(e.at + REMINDER_PROBLEM_DAYS * DAY_MS);
    if (at <= now || at > end) continue;
    const where = e.site.trim();
    out.push({
      key: pushKey.problem(e.id), at, title: `Problem otwarty od ${REMINDER_PROBLEM_DAYS} dni`,
      body: clip(`${where ? `${where}: ` : ""}${firstLine(e.text) || "bez opisu"}`, 200), url: "/praca",
    });
  }
  // Serwis: rano w dniu wizyty — także budowy w archiwum (serwis jest po odbiorze).
  // Wizyta wciąż otwarta następnego dnia rano dostaje drugie przypomnienie („zaległy”) z osobnym kluczem.
  for (const [siteId, site] of Object.entries(input.sites ?? {})) {
    for (const c of site.service ?? []) {
      if (c.done !== undefined || !c.due) continue;
      const [y, m, d] = c.due.split("-").map(Number);
      const onDay = new Date(y, m - 1, d, QUIET_TO).getTime();
      if (onDay > now && onDay <= end) {
        out.push({ key: pushKey.service(c.id, c.due), at: onDay, title: `Serwis dziś: ${site.name}`, body: clip(c.text, 200), url: siteCardUrl(siteId) });
      }
      const late = new Date(y, m - 1, d + 1, QUIET_TO).getTime();
      if (late > now && late <= end) {
        out.push({ key: pushKey.service(c.id, `${c.due}+1`), at: late, title: `Serwis zaległy: ${site.name}`, body: clip(`${c.text} — termin był ${c.due}`, 200), url: siteCardUrl(siteId) });
      }
    }
  }
  for (const [siteId, site] of Object.entries(input.sites ?? {})) {
    if (site.archived !== undefined) continue;
    for (const s of site.shortages ?? []) {
      // Dostawa w dniu terminu (2.2): rano tego dnia, zanim zacznie się liczyć spóźnienie.
      if (s.status === "ordered" && s.due !== undefined) {
        const dd = new Date(s.due);
        const morning = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate(), QUIET_TO).getTime();
        if (morning > now && morning <= end) {
          out.push({ key: pushKey.delivery(s.id, s.due), at: morning, title: `Dostawa dziś: ${site.name}`, body: clip(`${s.text}${s.qty ? ` (${s.qty})` : ""}`, 200), url: siteCardUrl(siteId) });
        }
      }
      const from = orderLateFrom(s);
      if (from === null) continue;
      const at = outsideQuietHours(from);
      if (at <= now || at > end) continue;
      // Z datą dostawy klucz to ta data (zmiana dostawy = nowe powiadomienie); bez niej — jak dotąd, od zmiany.
      out.push({
        key: pushKey.order(s.id, s.due ?? s.changed ?? s.at), at, title: "Materiał zamówiony, a nie dojechał",
        body: clip(
          `${site.name}: ${s.text}${s.qty ? ` (${s.qty})` : ""} — ${s.due !== undefined ? "dostawa miała być tego dnia" : `zamówione ${REMINDER_ORDER_DAYS} dni temu`}.`,
          200,
        ),
        url: siteCardUrl(siteId),
      });
    }
  }
  return out;
}

interface PushSchedulePlan {
  items: PushItem[];
  total: number;
  /** Ile pozycji nie zmieściło się w limicie (widać w Ustawieniach). */
  dropped: number;
  /** To samo według kategorii (`PUSH_CATEGORIES`); tylko kategorie, z których coś odpadło. */
  droppedBy: Partial<Record<PushCategoryId, number>>;
  /** Czas ostatniej zachowanej pozycji, gdy lista została obcięta; `null` = zmieściło się wszystko. */
  horizonEnd: number | null;
}

/**
 * Harmonogram do serwera z limitem `PUSH_MAX_ITEMS` (S1 audytu 2). Jedna lista po czasie: przy nadmiarze odpadają
 * najdalsze terminy, nie cała grupa — lista odświeża się przy każdym otwarciu i co godzinę, więc skutkiem jest
 * krótszy horyzont (`horizonEnd`), a nie zgubiony jutrzejszy budzik. Przy równym czasie kolejność grup jak dawniej
 * (notatki, Praca, Grafik i raporty). Koniec próby szczelności (`t:`) to umówiony moment — nigdy nie odpada.
 */
export function buildPushSchedulePlan(input: PushInput): PushSchedulePlan {
  const { now } = input;
  const end = now + horizonOf(input) * DAY_MS;
  const groups = [
    noteItems(input.notes, now, end),
    studyItems(input, now, end),
    [...eveningItems(input, now), ...reportItems(input, now), ...shiftAlarmItems(input, now), ...shiftEndItems(input, now)],
  ];
  const quiet = input.quiet ? cleanQuietHours(input.quiet) : undefined;
  const ranked = groups
    .flatMap((g, rank) => g.map((item) => ({ item, rank })))
    .filter(({ item }) => !isPushCategoryOff(item.key, input.off))
    // C1: godziny ciszy przesuwają terminy na swój koniec; klucz zostaje (odhaczenie i „już pokazane” bez zmian).
    .map(({ item, rank }) => ({ item: quiet && !QUIET_EXEMPT.some((p) => item.key.startsWith(p)) ? { ...item, at: moveOutOfQuiet(item.at, quiet) } : item, rank }))
    .sort((a, b) => a.item.at - b.item.at || a.rank - b.rank)
    .map(({ item }) => item);
  if (input.morning && TIME_RE.test(input.morning)) foldIntoMorning(ranked, input, input.morning, quiet);
  const fixed = ranked.filter((i) => FIXED_PREFIXES.some((p) => i.key.startsWith(p)));
  const rest = ranked.filter((i) => !FIXED_PREFIXES.some((p) => i.key.startsWith(p)));
  const kept = rest.slice(0, Math.max(0, (input.maxItems ?? PUSH_MAX_ITEMS) - fixed.length));
  const droppedBy: Partial<Record<PushCategoryId, number>> = {};
  for (const i of rest.slice(kept.length)) {
    const cat = categoryOf(i.key);
    if (cat) droppedBy[cat] = (droppedBy[cat] ?? 0) + 1;
  }
  const dropped = rest.length - kept.length;
  return {
    // S4 audytu 2: serwer i tak tnie tytuł po cichu do 120 znaków — tniemy tu, z wielokropkiem, każdą pozycję naraz.
    items: [...fixed, ...kept].sort((a, b) => a.at - b.at).map((i) => (i.title.length > PUSH_TITLE_MAX ? { ...i, title: clip(i.title, PUSH_TITLE_MAX) } : i)),
    total: ranked.length,
    dropped,
    droppedBy,
    horizonEnd: dropped > 0 && kept.length > 0 ? kept[kept.length - 1].at : null,
  };
}

const PRESSURE_PREFIX = "t:";
/** Umówione co do minuty i krótkie: koniec próby i koniec przerwy (C2.6) nie odpadają przy limicie. */
const FIXED_PREFIXES = [PRESSURE_PREFIX, "c:"];
const LEADS_PER_SERIES = 3;
/** Najwięcej wystąpień jednej serii — codzienna na pełny horyzont APK (`NATIVE_HORIZON_DAYS`). */
const SERIES_MAX = 62;
/**
 * Nie przesuwane przez godziny ciszy: liczniki uruchomione przez użytkownika (koniec próby, koniec przerwy) i alarm
 * przed zmianą w Grafiku — ten ma właśnie obudzić.
 */
const QUIET_EXEMPT = [...FIXED_PREFIXES, "a:"];

/** Serwis i dostawa w dniu terminu — to, co i tak przychodzi rano; przy podsumowaniu wchodzi do niego. */
const MORNING_FOLDED = /^(v:[^:]+:\d{4}-\d{2}-\d{2}|d:.+)$/;
const hm = (t: number) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
const remindersPl = (n: number) => (n === 1 ? "1 przypomnienie" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `${n} przypomnienia` : `${n} przypomnień`);

/**
 * C2 planu powiadomień: poranne podsumowanie dnia (`m:` + dzień) o wybranej godzinie — zmiana z Grafiku, przypomnienia
 * notatek do końca dnia, serwis i dostawy. Serwis i dostawa „dziś” (rano tego dnia) wchodzą do podsumowania zamiast
 * osobnych powiadomień; przypomnienia notatek zostają o swojej godzinie. Dzień bez niczego — bez podsumowania.
 * Zmienia `list` w miejscu (posortowaną po czasie).
 */
function foldIntoMorning(list: PushItem[], input: PushInput, time: string, quiet: QuietHours | undefined): void {
  const { now } = input;
  const typesById = new Map<string, ShiftType>((input.shifts?.types ?? []).map((t) => [t.id, t]));
  const folded = new Set<PushItem>();
  const added: PushItem[] = [];
  for (let i = 0; i < horizonOf(input); i++) {
    const day = addDays(new Date(now), i);
    const key = dayKeyOf(day.getTime());
    const base = wallClock(day, minutesOf(time));
    const at = quiet ? moveOutOfQuiet(base, quiet) : base;
    if (at <= now || dayKeyOf(at) !== key) continue;
    const dayEnd = wallClock(day, 24 * 60);
    const parts: string[] = [];
    const lines: string[] = [];
    const entry = input.shifts?.days[key];
    const shiftBase = entry && typesById.get(entry.type);
    if (entry && shiftBase) {
      const t = dayType(shiftBase, entry);
      if (isWorkType(t)) parts.push(t.start && t.end ? `zmiana ${t.start}–${t.end}` : `zmiana ${t.name}`);
    }
    const notes = list.filter((x) => x.key.startsWith("n:") && !x.key.endsWith(":lead") && x.at >= at && x.at < dayEnd);
    if (notes.length) parts.push(remindersPl(notes.length));
    for (const n of notes) lines.push(`${hm(n.at)} ${n.title}`);
    // Serwis i dostawa przychodzą rano (7:00, albo na koniec ciszy) — bierzemy też te sprzed godziny podsumowania.
    const morningOf = list.filter((x) => MORNING_FOLDED.test(x.key) && dayKeyOf(x.at) === key && x.at >= wallClock(day, 0));
    const service = morningOf.filter((x) => x.key.startsWith("v:"));
    const delivery = morningOf.filter((x) => x.key.startsWith("d:"));
    if (service.length) parts.push(service.length === 1 ? "serwis" : `serwis ×${service.length}`);
    if (delivery.length) parts.push(delivery.length === 1 ? "dostawa" : `dostawy ×${delivery.length}`);
    for (const x of [...service, ...delivery]) lines.push(`${x.title}${x.body ? ` — ${x.body}` : ""}`);
    if (!parts.length) continue;
    for (const x of morningOf) folded.add(x);
    added.push({ key: pushKey.morning(key), at, title: clip(`Dziś: ${parts.join(", ")}`, PUSH_TITLE_MAX), body: clip(lines.join(" · ") || "Plan dnia w zakładce Dziś.", MORNING_BODY_MAX), url: "/dzis" });
  }
  const next = [...list.filter((x) => !folded.has(x)), ...added].sort((a, b) => a.at - b.at || (a.key.startsWith("m:") ? -1 : b.key.startsWith("m:") ? 1 : 0));
  list.splice(0, list.length, ...next);
}
/** Limit treści serwera (`push-server/core.js`, `LIMITS.body`). */
const MORNING_BODY_MAX = 240;

function categoryOf(key: string): PushCategoryId | null {
  return PUSH_CATEGORIES.find((c) => c.prefixes.some((p) => key.startsWith(p)))?.id ?? null;
}

export function buildPushSchedule(input: PushInput): PushItem[] {
  return buildPushSchedulePlan(input).items;
}
