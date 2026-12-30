import { timeHm } from "@/lib/dateFormat";
import type { JournalEntry } from "./journalEntry";
import type { SiteCard } from "./sites";
import { entrySiteId } from "./siteKey";
import { openShortages } from "./shortages";
import { stageProgress } from "./stages";
import { dueServiceCalls } from "./service";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";
import { tradePack } from "./trades/registry";

/**
 * Lista przed wejściem na budowę: stałe punkty (BHP, narzędzia, materiał) — wspólne dla wszystkich
 * budów, do zmiany przez użytkownika — oraz punkty „na tej budowie” liczone z karty: kod do bramy,
 * braki, dostawa na dziś, następny etap, otwarte problemy, serwis. Odhaczenia zapisuje się per
 * budowa i dzień; „Wchodzę” zapisuje godzinę wejścia. Czysta logika — zapis w `yEntryCheck.ts`.
 */

export interface CheckItem {
  /** Stałe id punktu: domyślne czytelne, własne `k-…`, z karty budowy `ctx-…`. */
  id: string;
  text: string;
}

export interface CheckRecord {
  /** Id budowy (`SiteCard.id` albo `siteKey(nazwa)`). */
  site: string;
  /** Dzień „2026-10-22” (czas lokalny). */
  day: string;
  /** Id odhaczonych punktów — także punktów z karty. */
  done: string[];
  /** Wejście na budowę (ms) — „Wchodzę”; brak = lista jeszcze otwarta. */
  at?: number;
  /**
   * Wyjście z budowy (ms) — „Wychodzę” (1.6 planu Praca 2026-10-24). Tylko przy `at`; para podpowiada
   * godziny budowy w oknie „Godziny na budowach”. Starsza wersja aplikacji pole pomija (i może je zgubić
   * przy własnym zapisie odhaczeń tego dnia).
   */
  leftAt?: number;
}

/** Klucze rekordu znane tej wersji — reszta (z nowszej wersji) zostaje przy zapisie (`yEntryCheck.setRecord`). */
export const RECORD_KEYS: readonly string[] = ["site", "day", "done", "at", "leftAt"];

export const CHECK_ITEM_MAX = 80;
export const CHECK_ITEMS_MAX = 20;
/** Ile dni wstecz trzymamy odhaczenia — starsze wypadają przy zapisie nowego dnia. */
const CHECK_KEEP_DAYS = 120;

/** Lista hydraulika (`trades/`) — dopóki użytkownik nie zmieni jej na własną. */
export const DEFAULT_CHECK_ITEMS = tradePack().entryCheck;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SEP = "\u0001";

export const recordKey = (site: string, day: string) => ["r", site, day].join(SEP);
export const isRecordKey = (key: string) => key.startsWith(`r${SEP}`);
/** Osobne klucze godziny wejścia i wyjścia: odhaczanie na drugim telefonie przepisuje cały wpis `r` i gubiło obie (B5). */
export const enterKey = (site: string, day: string) => ["a", site, day].join(SEP);
export const leaveKey = (site: string, day: string) => ["l", site, day].join(SEP);
/** Dzień klucza wpisu, wejścia albo wyjścia; `null` = inny klucz mapy. */
export const checkKeyDay = (key: string): string | null => {
  const [kind, site, day] = key.split(SEP);
  return (kind === "r" || kind === "a" || kind === "l") && site && day ? day : null;
};

/** Do której godziny po północy wejście z wczoraj uznajemy za trwające. */
const NIGHT_END_HOUR = 5;

/**
 * Dzień listy „teraz”: zwykle dzisiejszy, a w nocy (do 5:00) wczorajszy, jeśli wczoraj zapisano wejście bez wyjścia
 * i dziś jeszcze nie ma nowego (audyt B16: po północy „Wychodzę” znikało, a godziny z nocnej roboty przepadały).
 */
export function openCheckDay(records: ReadonlyMap<string, CheckRecord>, site: string, now: number): string {
  const today = localDayKey(new Date(now));
  if (new Date(now).getHours() >= NIGHT_END_HOUR || records.get(recordKey(site, today))?.at !== undefined) return today;
  const yesterday = addDaysToKey(today, -1);
  const last = records.get(recordKey(site, yesterday));
  return last?.at !== undefined && last.leftAt === undefined ? yesterday : today;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Lista punktów z dokumentu albo kopii; `undefined` = nie lista (zostaje domyślna). */
export function cleanCheckItems(raw: unknown): CheckItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: CheckItem[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    const item = v as Partial<CheckItem> | null;
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || item.id.length > 40) continue;
    if (seen.has(item.id) || item.id.startsWith("ctx-")) continue;
    const t = text(item.text, CHECK_ITEM_MAX);
    if (!t) continue;
    seen.add(item.id);
    out.push({ id: item.id, text: t });
    if (out.length >= CHECK_ITEMS_MAX) break;
  }
  return out;
}

export function cleanRecord(raw: unknown): CheckRecord | null {
  const r = raw as Partial<CheckRecord> | null;
  if (!r || typeof r !== "object" || typeof r.site !== "string" || !r.site || r.site.length > 64) return null;
  if (typeof r.day !== "string" || !DAY_RE.test(r.day)) return null;
  const done = Array.isArray(r.done)
    ? [...new Set(r.done.filter((x): x is string => typeof x === "string" && !!x && x.length <= 40))].slice(0, CHECK_ITEMS_MAX + 10)
    : [];
  const at = typeof r.at === "number" && Number.isFinite(r.at) ? r.at : undefined;
  const leftAt = at !== undefined && typeof r.leftAt === "number" && Number.isFinite(r.leftAt) && r.leftAt >= at ? r.leftAt : undefined;
  return { site: r.site, day: r.day, done, ...(at !== undefined ? { at } : {}), ...(leftAt !== undefined ? { leftAt } : {}) };
}

const listLine = (names: readonly string[], max = 3) =>
  names.slice(0, max).join(", ") + (names.length > max ? ` i ${names.length - max} więcej` : "");

/**
 * Punkty z karty budowy na dziś. Id są stałe dla rodzaju punktu (np. `ctx-braki`), więc odhaczenie
 * zostaje, gdy w ciągu dnia zmieni się treść (dojdzie brak). Etap tylko z zapisanej listy etapów —
 * budowa bez niej dostałaby „Kanalizację podposadzkową” z listy domyślnej, co rzadko jest prawdą.
 */
export function siteContextItems(
  site: Pick<SiteCard, "id" | "access" | "stages" | "shortages" | "service">,
  journal: readonly JournalEntry[],
  today: string,
  /** Koniec dzisiejszego dnia (ms) — dostawa zaplanowana do tej chwili jest „na dziś”. */
  todayEnd: number,
): CheckItem[] {
  const out: CheckItem[] = [];
  const add = (id: string, t: string) => out.push({ id, text: t.slice(0, 160) });
  if (site.access) add("ctx-dostep", `Dostęp: ${site.access}`);
  const open = openShortages(site.shortages ?? []);
  const missing = open.filter((s) => s.status === "missing").map((s) => s.text);
  if (missing.length) add("ctx-braki", `Brakuje: ${listLine(missing)} — weź albo zamów`);
  const delivery = open.filter((s) => s.status === "ordered" && s.due !== undefined && s.due <= todayEnd).map((s) => s.text);
  if (delivery.length) add("ctx-dostawa", `Dostawa na dziś: ${listLine(delivery)} — odbierz i sprawdź`);
  if (site.stages) {
    const next = stageProgress(site.stages).next;
    if (next) add("ctx-etap", `Dziś w planie: ${next.name}`);
  }
  const problems = journal.filter((e) => e.kind === "problem" && e.resolved === undefined && entrySiteId(e) === site.id);
  if (problems.length) {
    const newest = problems.reduce((a, b) => (b.at > a.at ? b : a));
    const first = newest.text.trim().split("\n")[0].slice(0, 60);
    add("ctx-problemy", problems.length === 1 ? `Otwarty problem: ${first || "bez opisu"}` : `Otwarte problemy: ${problems.length} — najnowszy: ${first || "bez opisu"}`);
  }
  const calls = dueServiceCalls(site.service ?? [], today);
  if (calls.length) add("ctx-serwis", `Serwis: ${listLine(calls.map((c) => c.text.slice(0, 50)), 2)}`);
  return out;
}

interface CheckStatus {
  done: number;
  total: number;
  /** Wejście zapisane („Wchodzę”). */
  entered: boolean;
  at?: number;
  /** Wyjście zapisane („Wychodzę”). */
  leftAt?: number;
}

/** Postęp: liczą się tylko punkty, które są dziś na liście (odhaczenie usuniętego punktu nie zawyża). */
export function checkStatus(items: readonly CheckItem[], record: CheckRecord | undefined): CheckStatus {
  const done = new Set(record?.done ?? []);
  return {
    done: items.filter((i) => done.has(i.id)).length,
    total: items.length,
    entered: record?.at !== undefined,
    ...(record?.at !== undefined ? { at: record.at } : {}),
    ...(record?.leftAt !== undefined ? { leftAt: record.leftAt } : {}),
  };
}

export function toggleCheck(record: CheckRecord | undefined, site: string, day: string, itemId: string): CheckRecord {
  const done = new Set(record?.done ?? []);
  if (done.has(itemId)) done.delete(itemId); else done.add(itemId);
  return {
    site, day, done: [...done],
    ...(record?.at !== undefined ? { at: record.at } : {}),
    ...(record?.leftAt !== undefined ? { leftAt: record.leftAt } : {}),
  };
}

export function enterSite(record: CheckRecord | undefined, site: string, day: string, at: number): CheckRecord {
  return { site, day, done: [...(record?.done ?? [])], at };
}

/** Cofnięcie wejścia: odhaczenia zostają, lista znów otwarta (wyjście bez wejścia też znika). */
export function reopenCheck(record: CheckRecord): CheckRecord {
  return { site: record.site, day: record.day, done: [...record.done] };
}

/** „Wychodzę”: zapisuje wyjście; bez wejścia (albo przed nim) — bez zmian. */
export function leaveSite(record: CheckRecord, at: number): CheckRecord {
  if (record.at === undefined || at < record.at) return { ...record, done: [...record.done] };
  return { ...record, done: [...record.done], leftAt: at };
}

/** Cofnięcie wyjścia: wejście i odhaczenia zostają. */
export function unleaveSite(record: CheckRecord): CheckRecord {
  const { leftAt: _l, ...rest } = record;
  return { ...rest, done: [...record.done] };
}

/** Budowy z wejściem bez wyjścia, od najwcześniejszego wejścia (krok 1.8: „Zakończ dzień” pyta o ich wyjście). */
export function openPresences(records: ReadonlyMap<string, CheckRecord>, now: number): (CheckRecord & { at: number })[] {
  return [...records.values()]
    .filter((r): r is CheckRecord & { at: number } => r.at !== undefined && r.leftAt === undefined && r.at <= now && r.day === openCheckDay(records, r.site, now))
    .sort((a, b) => a.at - b.at);
}

/** Dni, których wizyty podsumowuje „Zakończ dzień”: dziś, a w nocy (do 5:00) także wczoraj, od wcześniejszego. */
export function visitDays(now: number): string[] {
  const today = localDayKey(new Date(now));
  return new Date(now).getHours() >= NIGHT_END_HOUR ? [today] : [addDaysToKey(today, -1), today];
}

/** Podpowiedź wyjścia: wejście na następną budowę tego dnia, a gdy go nie ma — teraz. */
export function suggestedExit(record: CheckRecord & { at: number }, records: ReadonlyMap<string, CheckRecord>, now: number): number {
  const later = [...records.values()].filter((r) => r.day === record.day && r.site !== record.site && r.at !== undefined && r.at > record.at && r.at <= now).map((r) => r.at!);
  return later.length > 0 ? Math.min(...later) : now;
}

/** Chwila wyjścia z godziny „HH:MM”: ostatnia taka godzina przed `now`; `null` = zły zapis albo przed wejściem. */
export function exitAt(record: CheckRecord, time: string, now: number): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m || record.at === undefined) return null;
  const d = new Date(now);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1); // po północy „23:30” to wczoraj
  // Pole ma pełne minuty, wejście także sekundy: ta sama minuta to jeszcze nie „przed wejściem”.
  return d.getTime() >= Math.floor(record.at / 60_000) * 60_000 ? Math.max(d.getTime(), record.at) : null;
}

/**
 * Czas od „Wchodzę” do „Wychodzę” w minutach, zaokrąglony do 5 min (jak pole godzin) — podpowiedź
 * godzin budowy. `null` = brak pary albo ponad dobę.
 */
export function presenceMinutes(record: CheckRecord | undefined): number | null {
  if (record?.at === undefined || record.leftAt === undefined) return null;
  const min = Math.round((record.leftAt - record.at) / 60_000 / 5) * 5;
  return min > 0 && min <= 24 * 60 ? min : null;
}

/**
 * Q2 planu „Praca w pracy”: biegnący czas na budowie („2:15”) — po „Wchodzę”, przed „Wychodzę”, do 24 h. `null`, gdy
 * liczenie nie trwa. Minuty w dół, bez zaokrąglania do 5 (to robi dopiero `presenceMinutes` przy podziale godzin).
 */
export function runningPresence(record: CheckRecord | undefined, now: number): string | null {
  if (record?.at === undefined || record.leftAt !== undefined) return null;
  const min = Math.floor((now - record.at) / 60_000);
  if (min < 0 || min > 24 * 60) return null;
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

/** Nowy punkt na końcu listy; pusty tekst albo pełna lista — bez zmian. */
export function addCheckItem(items: readonly CheckItem[], t: string, makeId: () => string = () => `k-${crypto.randomUUID().slice(0, 8)}`): CheckItem[] {
  const clean = text(t, CHECK_ITEM_MAX);
  if (!clean || items.length >= CHECK_ITEMS_MAX) return items.map((i) => ({ ...i }));
  return [...items.map((i) => ({ ...i })), { id: makeId(), text: clean }];
}

/** Dzień, przed którym odhaczenia można już wyrzucić. */
export function keepFrom(today: string, days = CHECK_KEEP_DAYS): string {
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(y, m - 1, d - days);
  return localDayKey(dt);
}

const hhmm = (at: number) => timeHm(new Date(at));

/** Linia do raportu dnia: „Lista przed wejściem: 8/8, wejście 07:12, wyjście 15:30”. */
export function checkLine(status: CheckStatus): string {
  const base = `Lista przed wejściem: ${status.done}/${status.total}`;
  if (status.at === undefined) return base;
  return status.leftAt !== undefined ? `${base}, wejście ${hhmm(status.at)}, wyjście ${hhmm(status.leftAt)}` : `${base}, wejście ${hhmm(status.at)}`;
}
