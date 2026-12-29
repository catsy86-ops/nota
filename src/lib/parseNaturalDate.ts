import { fold } from "./fold";

/** Dni tygodnia po złożeniu ogonków (0 = niedziela); używa też `parseRepeat.ts`. */
export const WEEKDAYS: Record<string, number> = {
  "niedziela": 0, "niedziele": 0,
  "poniedzialek": 1,
  "wtorek": 2,
  "sroda": 3, "srode": 3,
  "czwartek": 4,
  "piatek": 5,
  "sobota": 6, "sobote": 6,
  // Skróty z pola terminu (Q3): „pt 9:30”. Dopasowanie tylko na cały wyraz (patrz niżej).
  "pn": 1, "wt": 2, "sr": 3, "czw": 4, "pt": 5, "sb": 6, "nd": 0,
};

/** Miesiące w dopełniaczu („12 listopada”), bez polskich znaków (tekst już je zdejmuje). */
const MONTHS: Record<string, number> = {
  "stycznia": 1, "lutego": 2, "marca": 3, "kwietnia": 4, "maja": 5, "czerwca": 6,
  "lipca": 7, "sierpnia": 8, "wrzesnia": 9, "pazdziernika": 10, "listopada": 11, "grudnia": 12,
};

function withTime(base: Date, hours: number, minutes: number): Date {
  const d = new Date(base);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

/** Pora dnia bez godziny: „rano” 9:00, „po południu” 15:00, „wieczorem” 18:00. */
function partOfDayHour(raw: string): number | null {
  if (/\brano\b/.test(raw)) return 9;
  if (/\bpo poludniu\b/.test(raw)) return 15;
  if (/\bwieczor(em)?\b/.test(raw)) return 18;
  return null;
}

/**
 * Data zapisana wprost: `2026-11-12`, `12.11`, `12.11.2026`, `12/11`, `12 listopada`.
 * Zwraca datę i resztę tekstu bez niej, żeby godzina nie wzięła dnia miesiąca („12” z „12.11”).
 * Dzień i miesiąc muszą istnieć; brak roku = najbliższy termin w przyszłości.
 */
function takeExplicitDate(raw: string, now: Date): { date: Date | null; rest: string; invalid: boolean } {
  const iso = raw.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  const dotted = raw.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?\b/);
  const named = raw.match(/\b(\d{1,2})\s+(stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia)\b/);

  let year: number | undefined;
  let month: number;
  let day: number;
  let whole: string;
  if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]); whole = iso[0];
  } else if (named) {
    day = Number(named[1]); month = MONTHS[named[2]]; whole = named[0];
  } else if (dotted) {
    day = Number(dotted[1]); month = Number(dotted[2]); whole = dotted[0];
    if (dotted[3]) year = dotted[3].length === 2 ? 2000 + Number(dotted[3]) : Number(dotted[3]);
  } else {
    return { date: null, rest: raw, invalid: false };
  }
  const rest = raw.replace(whole, " ");
  if (month < 1 || month > 12 || day < 1 || day > 31) return { date: null, rest, invalid: true };

  let y = year ?? now.getFullYear();
  let d = new Date(y, month - 1, day, 0, 0, 0, 0);
  if (d.getDate() !== day) return { date: null, rest, invalid: true };
  if (year === undefined && d.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
    y += 1;
    d = new Date(y, month - 1, day, 0, 0, 0, 0);
  }
  return { date: d, rest, invalid: false };
}

/** Data wprost w tekście bez ogonków — te same zapisy co w `takeExplicitDate`. */
const EXPLICIT_DATE = `(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[./]\\d{1,2}(?:[./](?:\\d{4}|\\d{2}))?|\\d{1,2}\\s+(?:${Object.keys(MONTHS).join("|")}))`;
/** Dzień tygodnia: „pt”, „pt.”, „w piatek”, „w przyszly piatek”. */
const WEEKDAY_PHRASE = `(?:we?\\s+)?(?:przyszl[ya]\\s+)?(?:${Object.keys(WEEKDAYS).join("|")})\\.?`;
/** Fraza dnia, po której gramatyka czyta godzinę. Bez „za 2 h” i „za 3 dni” — te godziny z tekstu nie biorą. */
const DAY_PHRASE = [
  "dzis(?:iaj)?", "jutro", "pojutrze", "(?:w|na)\\s+weekend", "(?:na\\s+)?koniec\\s+miesiaca",
  "za\\s+tydzien", "za\\s+\\d+\\s+tygod(?:nie|ni|nia)", "za\\s+(?:\\d+\\s+)?(?:miesiac|miesiace|miesiecy)",
  `(?:${WEEKDAY_PHRASE},?\\s+)?${EXPLICIT_DATE}`, WEEKDAY_PHRASE,
].join("|");
const PART_OF_DAY = "(?:rano|po\\s+poludniu|wieczor(?:em)?)";
/** „jutro 7.30”, „pt o 14.05”, „jutro rano 7.30”, „jutro 7.30 rano”. Po godzinie nic więcej: „jutro 2.50 zl” to kwota. */
const DOTTED_TIME_AFTER_DAY = new RegExp(`^(${DAY_PHRASE}),?\\s+(?:${PART_OF_DAY}\\s+)?(o\\s+)?(\\d{1,2})\\.(\\d{2})(?:\\s+${PART_OF_DAY})?$`);
const DOTTED_TIME_ONLY = /^o\s+(\d{1,2})\.(\d{2})$/;

/**
 * Godzina z kropką („jutro 7.30”) → z dwukropkiem. Kropka zapisuje też datę, więc jest godziną tylko po frazie dnia albo
 * po „o”. „pt 13.11”, gdy najbliższy piątek to właśnie 13 listopada, zostaje datą — chyba że stoi przed nią „o”.
 */
function dottedTimeToColon(raw: string, now: Date): string {
  // Ostatnie wystąpienie: w „12.11 12.11” godziną jest drugie.
  const toColon = (h: string, m: string) => {
    const at = raw.lastIndexOf(`${h}.${m}`);
    return `${raw.slice(0, at)}${h}:${m}${raw.slice(at + h.length + 1 + m.length)}`;
  };
  const isClock = (h: string, m: string) => Number(h) <= 23 && Number(m) <= 59;
  const only = DOTTED_TIME_ONLY.exec(raw);
  if (only) return isClock(only[1], only[2]) ? toColon(only[1], only[2]) : raw;
  const match = DOTTED_TIME_AFTER_DAY.exec(raw);
  if (!match) return raw;
  const [, dayPhrase, withO, h, m] = match;
  if (!isClock(h, m)) return raw;
  if (!withO) {
    const day = parseNaturalDate(dayPhrase, now);
    if (day && day.getDate() === Number(h) && day.getMonth() + 1 === Number(m)) return raw;
  }
  return toColon(h, m);
}

/**
 * Parsuje proste, polskojęzyczne wyrażenia czasu ("jutro 15:00", "za 2h", "za godzinę",
 * "w piątek 10:00", "12.11 9:00", "12 listopada", "w przyszły poniedziałek", "jutro rano")
 * na konkretną datę. Zwraca null, jeśli wyrażenie nie zostało rozpoznane albo data jest nieistniejąca.
 */
export function parseNaturalDate(input: string, now: Date = new Date()): Date | null {
  let raw = fold(input.trim());
  if (!raw) return null;
  raw = dottedTimeToColon(raw, now);

  // Data wprost wychodzi z tekstu najpierw, żeby „12.11” czy „12 listopada” nie były godziną.
  const explicit = takeExplicitDate(raw, now);
  if (explicit.invalid) return null;
  raw = explicit.rest.replace(/\s+/g, " ").trim();

  // Godzina z dwukropkiem („15:30”; kropkę zamienił `dottedTimeToColon`) albo sama liczba („jutro 15”, „o 15”).
  const timeMatch = raw.match(/(\d{1,2}):(\d{2})/);
  const bareHour = !timeMatch && !/^za\s/.test(raw) ? raw.match(/(?:^|\s)(\d{1,2})(?:\s|$)/) : null;
  const hours = timeMatch ? Number(timeMatch[1]) : bareHour ? Number(bareHour[1]) : null;
  const minutes = timeMatch ? Number(timeMatch[2]) : bareHour ? 0 : null;
  if (hours !== null && (hours > 23 || (minutes as number) > 59)) return null;
  const part = partOfDayHour(raw);
  // Godzina z liczby, a jeśli jej brak — pora dnia, a jeśli i jej brak — domyślna.
  const hourFor = (fallback: number) => ({ h: hours ?? part ?? fallback, m: minutes ?? 0 });
  /** Data z godziną z tekstu, a bez niej — bez zmiany godziny. */
  const atClock = (d: Date) => (hours !== null ? withTime(d, hours, minutes ?? 0) : d);

  if (explicit.date) {
    const { h, m } = hourFor(9);
    return withTime(explicit.date, h, m);
  }

  // "za tydzień" — siedem dni później, o tej samej godzinie, jeśli została podana.
  if (/^za\s+tydzien\b/.test(raw)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 7);
    return atClock(d);
  }

  // "w weekend" / "na weekend" — najbliższa sobota (w sobotę dziś, o ile godzina nie minęła, inaczej za tydzień; w niedzielę — sobota za 6 dni).
  if (/^(w|na)\s+weekend\b/.test(raw)) {
    const d = new Date(now);
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
    const { h, m } = hourFor(9);
    const at = withTime(d, h, m);
    if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 7);
    return at;
  }

  // "koniec miesiąca" — ostatni dzień tego miesiąca (gdy godzina minęła, następnego).
  if (/^(na\s+)?koniec\s+miesiaca\b/.test(raw)) {
    const { h, m } = hourFor(9);
    let at = withTime(new Date(now.getFullYear(), now.getMonth() + 1, 0), h, m);
    if (at.getTime() <= now.getTime()) at = withTime(new Date(now.getFullYear(), now.getMonth() + 2, 0), h, m);
    return at;
  }

  // "za 2 tygodnie", "za 3 tygodni" — N × 7 dni, godzina z tekstu albo ta sama co teraz.
  const weeksMatch = raw.match(/^za\s+(\d+)\s+tygod(?:nie|ni|nia)\b/);
  if (weeksMatch) {
    const d = new Date(now);
    d.setDate(d.getDate() + 7 * Number(weeksMatch[1]));
    return atClock(d);
  }

  // "za miesiąc", "za 2 miesiące" — ten sam dzień miesiąca (krótszy miesiąc: jego ostatni dzień).
  const monthsMatch = raw.match(/^za\s+(?:(\d+)\s+)?(?:miesiac|miesiace|miesiecy)\b/);
  if (monthsMatch) {
    const n = monthsMatch[1] ? Number(monthsMatch[1]) : 1;
    const target = new Date(now.getFullYear(), now.getMonth() + n, 1, now.getHours(), now.getMinutes());
    target.setDate(Math.min(now.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()));
    return atClock(target);
  }

  // "za godzinę" (bez liczby) — godzina od teraz.
  if (/^za\s+godzine\b/.test(raw)) {
    const d = new Date(now);
    d.setHours(d.getHours() + 1);
    return d;
  }

  // "za X h/godz/min/dni"
  const relMatch = raw.match(/^za\s+(\d+)\s*(godz(?:in[aey]?)?|h|min(?:ut[aey]?)?|m|dni|dzien|dzi[ae]n)/);
  if (relMatch) {
    const amount = Number(relMatch[1]);
    const unit = relMatch[2];
    const d = new Date(now);
    if (unit.startsWith("godz") || unit === "h") {
      d.setHours(d.getHours() + amount);
    } else if (unit.startsWith("min") || unit === "m") {
      d.setMinutes(d.getMinutes() + amount);
    } else {
      d.setDate(d.getDate() + amount);
    }
    return d;
  }

  // "dzis", "dzisiaj"
  if (/^dzis(iaj)?\b/.test(raw)) {
    if (hours !== null) return withTime(now, hours, minutes ?? 0);
    if (part !== null) return withTime(now, part, 0);
    // Bez godziny: najbliższa pełna godzina w przyszłości (nie termin w przeszłości), najwyżej 23:00.
    return withTime(now, Math.min(now.getHours() + 1, 23), 0);
  }

  // "jutro"
  if (/^jutro\b/.test(raw)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    const { h, m } = hourFor(9);
    return withTime(d, h, m);
  }

  // "pojutrze"
  if (/^pojutrze\b/.test(raw)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 2);
    const { h, m } = hourFor(9);
    return withTime(d, h, m);
  }

  // "w piątek", "we środę", "w przyszły poniedziałek": przyimek nie wpływa na dzień.
  let dayText = raw.replace(/^(w|we)\s+/, "");
  let nextWeek = false;
  const nextWeekMatch = dayText.match(/^przyszl[ya]\s+(.+)$/);
  if (nextWeekMatch) {
    nextWeek = true;
    dayText = nextWeekMatch[1];
  }

  // nazwa dnia tygodnia, np. "poniedzialek 9:00" — najbliższe wystąpienie (jeśli dziś, to za tydzień)
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    // Na cały wyraz: „pt” pasuje do „pt 9:30”, ale nie do „ptaszek”.
    if (new RegExp(`^${name}(?![a-z])`).test(dayText)) {
      const d = new Date(now);
      const { h, m } = hourFor(9);
      if (nextWeek) {
        // Poniedziałek następnego tygodnia kalendarzowego (tydzień zaczyna się w poniedziałek).
        const monIdx = (d.getDay() + 6) % 7;
        const targetIdx = (weekday + 6) % 7;
        d.setDate(d.getDate() + (7 - monIdx) + targetIdx);
      } else {
        let diff = (weekday - d.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        d.setDate(d.getDate() + diff);
      }
      return withTime(d, h, m);
    }
  }

  // sama godzina, np. "15:30", "o 15:30" albo "o 15" — dziś, jeśli jeszcze nie minęła, inaczej jutro
  const onlyTime = timeMatch ? /^o?$/.test(raw.replace(timeMatch[0], "").trim()) : /^(o\s+)?\d{1,2}$/.test(raw);
  if (onlyTime && hours !== null) {
    const d = withTime(now, hours, minutes ?? 0);
    if (d.getTime() <= now.getTime()) {
      d.setDate(d.getDate() + 1);
    }
    return d;
  }

  return null;
}
