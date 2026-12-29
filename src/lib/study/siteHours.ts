import { entrySiteId } from "./siteKey";
import type { JournalEntry } from "./journalEntry";
import { cleanAuthor } from "./companyPrefs";

/**
 * Godziny na budowach (H2): ile z dnia pracy w Grafiku przypada na każdą budowę. Pozycja listy karty
 * budowy (`SiteCard.hours`, w mapie `studySiteItems` jako rodzaj `hours`) — jedna na dzień i osobę:
 * id = „dzień” (bez imienia) albo „dzień@imię” (imię z Ustawień → Praca), więc dwa telefony się nie nadpisują.
 *
 * Zasada, gdy nikt nic nie wpisał:
 * - wpisany podział wygrywa;
 * - jedyna budowa dnia (z wpisami) dostaje cały dzień z Grafiku;
 * - jedyna budowa bez wpisanych godzin przy innych wpisanych — resztę dnia;
 * - godziny wpisały co najmniej dwie osoby — budowa bez wpisanych jest nierozdzielona, bo Grafik jest jeden i nie wiadomo, czyja to reszta;
 * - kilka budów bez podziału — „nierozdzielone” (`null`), raport nie liczy wtedy pełnego dnia każdej z nich.
 * Czysta logika — zapis w `store.ts` (`setDayHours`), okno w `DayHoursDialog.tsx`.
 */

export interface SiteHours {
  /** „2026-10-14” albo „2026-10-14@marek” — jedna pozycja na dzień, budowę i osobę (`hoursId`). */
  id: string;
  minutes: number;
  /** Imię osoby, która wpisała godziny; brak = bez imienia. */
  by?: string;
}

const PERSON_SEP = "@";
/** Id godzin dnia `day` osoby `by`; wielkość liter w imieniu nie tworzy drugiej osoby. */
export const hoursId = (day: string, by?: string) => (by ? `${day}${PERSON_SEP}${by.toLocaleLowerCase("pl")}` : day);
/** Dzień „RRRR-MM-DD” z pozycji godzin. */
export const hoursDay = (h: Pick<SiteHours, "id">) => h.id.slice(0, 10);
const personOf = (h: Pick<SiteHours, "id">) => h.id.slice(11);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MAX_MINUTES = 24 * 60;

export function cleanSiteHours(raw: unknown): SiteHours[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: SiteHours[] = [];
  for (const h of raw as Partial<SiteHours>[]) {
    if (!h || typeof h.id !== "string" || !DAY_RE.test(h.id.slice(0, 10)) || seen.has(h.id)) continue;
    // Imię w id i w polu muszą się zgadzać — inaczej pozycji nie dałoby się potem poprawić ani usunąć.
    const by = cleanAuthor(h.by) ?? cleanAuthor(personOf(h as SiteHours));
    if (hoursId(hoursDay(h as SiteHours), by) !== h.id) continue;
    if (typeof h.minutes !== "number" || !Number.isFinite(h.minutes)) continue;
    const minutes = Math.round(h.minutes);
    if (minutes <= 0 || minutes > DAY_MAX_MINUTES) continue;
    seen.add(h.id);
    out.push({ id: h.id, minutes, ...(by ? { by } : {}) });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * Godziny z pola: „6”, „6,5”, „6.5”, „6:30”, „6 h 30”; pusty = `0` (bez godzin). Błędne — `null`.
 * Wynik w minutach, zaokrąglony do 5 min.
 */
export function parseHours(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t) return 0;
  let min: number;
  const hm = /^(\d{1,2})\s*(?::|h)\s*(\d{1,2})?\s*(?:min)?$/.exec(t);
  // Minuty to 0–59: „6:70” nie jest 7 h 10 min, tylko błędem wpisu.
  if (hm) { if (hm[2] !== undefined && Number(hm[2]) > 59) return null; min = Number(hm[1]) * 60 + Number(hm[2] ?? 0); }
  else if (/^\d{1,2}([.,]\d+)?\s*h?$/.test(t)) min = Number(t.replace(/\s*h$/, "").replace(",", ".")) * 60;
  else return null;
  if (!Number.isFinite(min) || min < 0 || min > DAY_MAX_MINUTES) return null;
  return Math.round(min / 5) * 5;
}

export interface DaySiteHours {
  siteId: string;
  site: string;
  /** Minuty tej budowy; `null` = nierozdzielone (kilka budów bez podziału). */
  minutes: number | null;
  /** Wpisane ręcznie (a nie wyliczone z zasady). */
  set: boolean;
  /** Kto ile wpisał — tylko gdy wpis ma imię albo jest ich kilka; `minutes` to ich suma. */
  people?: { by?: string; minutes: number }[];
}

export interface DayHours {
  key: string;
  /** Czas pracy z Grafiku (0 = brak zmiany albo nieobecność). */
  work: number;
  sites: DaySiteHours[];
  /** Część dnia bez budowy: praca minus wpisane i wyliczone godziny (może być ujemna — wpisano więcej). */
  rest: number;
  /** Ile osób wpisało godziny tego dnia (na wszystkich budowach). */
  persons: number;
}

type HoursCards = Readonly<Record<string, { name?: string; hours?: readonly SiteHours[] }>>;

/** Wpisy pogrupowane raz po dniach — `dayHours` dla wielu dni nie przechodzi wtedy za każdym razem całego dziennika. */
export function entriesByDay(journal: readonly JournalEntry[], dayKeyOf: (at: number) => string): Map<string, JournalEntry[]> {
  const byDay = new Map<string, JournalEntry[]>();
  for (const e of journal) {
    const key = dayKeyOf(e.at);
    const list = byDay.get(key);
    if (list) list.push(e); else byDay.set(key, [e]);
  }
  return byDay;
}

/**
 * Podział dnia `key`: budowy z wpisami tego dnia i budowy z wpisanymi godzinami. `work` — czas pracy
 * z Grafiku (`workOn` w `report.ts`), `dayKeyOf` — dzień wpisu (podane z zewnątrz, bez cyklu importów).
 */
export function dayHours(journal: readonly JournalEntry[], cards: HoursCards, work: number, key: string, dayKeyOf: (at: number) => string): DayHours {
  const names = new Map<string, string>();
  for (const e of journal) {
    const id = entrySiteId(e);
    if (id && dayKeyOf(e.at) === key && !names.has(id)) names.set(id, cards[id]?.name ?? e.site.trim());
  }
  const set = new Map<string, { by?: string; minutes: number }[]>();
  const byPerson = new Map<string, number>();
  for (const [id, card] of Object.entries(cards)) {
    const list = card.hours?.filter((x) => hoursDay(x) === key) ?? [];
    for (const h of list) byPerson.set(personOf(h), (byPerson.get(personOf(h)) ?? 0) + h.minutes);
    if (list.length > 0) {
      set.set(id, list.map((h) => ({ minutes: h.minutes, ...(h.by ? { by: h.by } : {}) })));
      if (!names.has(id)) names.set(id, card.name ?? id);
    }
  }
  const unset = [...names.keys()].filter((id) => !set.has(id));
  const setSum = [...byPerson.values()].reduce((s, m) => s + m, 0);
  const crew = byPerson.size > 1;
  const sites: DaySiteHours[] = [...names].map(([siteId, site]) => {
    const people = set.get(siteId);
    if (people) return { siteId, site, minutes: people.reduce((s, p) => s + p.minutes, 0), set: true, ...(people.length > 1 || people[0].by ? { people } : {}) };
    return { siteId, site, minutes: unset.length === 1 && !crew ? Math.max(0, work - setSum) : null, set: false };
  });
  const assigned = sites.reduce((s, x) => s + (x.minutes ?? 0), 0);
  // Kilka osób: Grafik to dzień jednej z nich, więc „bez budowy” liczy się od osoby z największą sumą, nie od sumy ekipy.
  const rest = sites.some((s) => s.minutes === null) ? 0 : work - (crew ? Math.max(...byPerson.values()) : assigned);
  return { key, work, sites, rest, persons: byPerson.size };
}

/** Minuty budowy w dniu albo `null` — nierozdzielone; budowy nie ma tego dnia — `0`. */
export function siteMinutesOn(day: DayHours, siteId: string): number | null {
  const s = day.sites.find((x) => x.siteId === siteId);
  return s ? s.minutes : 0;
}

/** Równy podział `work` minut między `count` budów, zaokrąglony do 5 min (0 budów = 0). */
export function evenShare(work: number, count: number): number {
  return count > 0 ? Math.round(work / count / 5) * 5 : 0;
}

interface SiteMinutesSum {
  /** Suma minut budowy w zakresie (dni nierozdzielone liczą się jako 0). */
  minutes: number;
  /** Dni z kilkoma budowami bez podziału — tych godzin nie da się jeszcze przypisać tej budowie. */
  unsplit: number;
}

/**
 * Godziny wielu budów z jednego dziennika (2.8): wpisy grupowane raz, a podział dnia liczony raz, przy pierwszym pytaniu —
 * „Należności” pytają o każdą budowę. Wynik żyje tyle, co wywołujący; bez pamięci globalnej, więc nic się nie starzeje.
 */
export function siteMinutesIndex(
  journal: readonly JournalEntry[], cards: HoursCards, workOf: (key: string) => number, dayKeyOf: (at: number) => string,
): (siteId: string, from: string, to: string) => { day: string; minutes: number | null }[] {
  const byDay = entriesByDay(journal, dayKeyOf);
  const daysOf = new Map<string, Set<string>>();
  /** Budowy dnia: z wpisami albo wpisanymi godzinami — pozostałe karty nic do podziału nie wnoszą. */
  const sitesOf = new Map<string, Set<string>>();
  const link = (map: Map<string, Set<string>>, key: string, value: string) => { const set = map.get(key); if (set) set.add(value); else map.set(key, new Set([value])); };
  const add = (day: string, id: string) => { link(daysOf, id, day); link(sitesOf, day, id); };
  for (const [day, list] of byDay) for (const e of list) add(day, entrySiteId(e));
  for (const [id, card] of Object.entries(cards)) for (const h of card.hours ?? []) add(hoursDay(h), id);
  const splits = new Map<string, DayHours>();
  const splitOf = (key: string): DayHours => {
    let split = splits.get(key);
    if (!split) {
      const own = Object.fromEntries([...sitesOf.get(key) ?? []].flatMap((id) => (cards[id] ? [[id, cards[id]] as const] : [])));
      splits.set(key, split = dayHours(byDay.get(key) ?? [], own, workOf(key), key, dayKeyOf));
    }
    return split;
  };
  return (siteId, from, to) => [...daysOf.get(siteId) ?? []].filter((d) => d >= from && d <= to).sort()
    .map((day) => ({ day, minutes: siteMinutesOn(splitOf(day), siteId) }));
}

/**
 * Minuty budowy dzień po dniu w zakresie `from`–`to` (włącznie, „RRRR-MM-DD”), od najstarszego; `null` = dzień z kilkoma
 * budowami bez podziału. Dni, w których budowa ma wpis albo wpisane godziny (inne nic jej nie dają). `workOf` = czas pracy
 * dnia z Grafiku (`workOn` w `report.ts`). Dla wielu budów naraz: `siteMinutesIndex`.
 */
export function siteMinutesByDay(
  journal: readonly JournalEntry[], cards: HoursCards, siteId: string, from: string, to: string,
  workOf: (key: string) => number, dayKeyOf: (at: number) => string,
): { day: string; minutes: number | null }[] {
  return siteMinutesIndex(journal, cards, workOf, dayKeyOf)(siteId, from, to);
}

/** Suma gotowych dni — karta budowy liczy dni raz, a z nich „łącznie” i miesiąc (5.1). */
export function sumSiteMinutes(days: readonly { minutes: number | null }[]): SiteMinutesSum {
  let minutes = 0;
  let unsplit = 0;
  for (const d of days) {
    if (d.minutes === null) unsplit++; else minutes += d.minutes;
  }
  return { minutes, unsplit };
}
