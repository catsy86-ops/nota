/**
 * Wspólne formaty dat (P2.1 planu Pracy 2026-12-08) — dawniej ten sam „dd.mm.rrrr” był napisany
 * w każdym pliku osobno. Czas lokalny urządzenia, cyfry z zerem wiodącym jak w dokumentach papierowych.
 */
const two = (n: number) => String(n).padStart(2, "0");

/** „09.12.2026” — data w protokołach, rozliczeniach, PDF-ach i podpisach zdjęć. */
export const dateDmy = (at: number | Date): string => {
  const d = new Date(at);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
};

/** „09.12” — krótka data przy etapach, brakach i w tabelach raportu. */
export const dateDm = (at: number | Date): string => {
  const d = new Date(at);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}`;
};

/** Klucz dnia „2026-12-09” → „09.12.2026”. */
export const dayKeyDmy = (key: string): string => key.split("-").reverse().join(".");

/** „14:35” — godzina w menu „/” i w znaczniku nowej notatki. */
export const timeHm = (at: number | Date): string => {
  const d = new Date(at);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};

const MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

/** „10 gru 2026, 14:35” — znacznik czasu w treści notatki (NN-3); ten sam zapis co „Data i czas” w nowej notatce. */
export const dateTimePl = (at: number | Date): string => {
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}, ${timeHm(d)}`;
};

// Fala 2.3: formaty słowne na jednym `Intl.DateTimeFormat` (tworzony raz) — dawniej `toLocale*String("pl-PL", {…})` w każdym pliku.
const WEEKDAY_LONG = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long" });
const MONTH_YEAR = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" });
const DATE_LONG = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" });

/** „środa, 9 grudnia” — nagłówki dnia. */
export const dateWeekdayLong = (at: number | Date): string => WEEKDAY_LONG.format(at);

/** „grudzień 2026” — nagłówki miesiąca. */
export const dateMonthYear = (at: number | Date): string => MONTH_YEAR.format(at);

/** „9 grudnia 2026” — data w tekście i na wydrukach. */
export const dateLong = (at: number | Date): string => DATE_LONG.format(at);

// Pozostałe kształty z widoków (jedna nazwa na zestaw opcji; wynik jak z `toLocale*String("pl-PL", …)`).
const make = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("pl-PL", o);
  return (at: number | Date): string => f.format(at);
};
const HM = { hour: "2-digit", minute: "2-digit" } as const;

/** „9.12.2026” — data w domyślnym zapisie przeglądarki (listy, podpisy, komunikaty). */
export const dateLocal = make({});
/** „9 gru 2026”. */
export const dateDMonY = make({ day: "numeric", month: "short", year: "numeric" });
/** „9 gru”. */
export const dateDMon = make({ day: "numeric", month: "short" });
/** „9.12” — bez zer. */
export const dateDMnum = make({ day: "numeric", month: "numeric" });
/** „9 gru, 14:35”. */
export const dateTimeDMon = make({ day: "numeric", month: "short", ...HM });
/** „9 grudnia 2026, 14:35”. */
export const dateTimeLongY = make({ day: "numeric", month: "long", year: "numeric", ...HM });
/** „9 grudnia, 14:35”. */
export const dateTimeLong = make({ day: "numeric", month: "long", ...HM });
/** „09.12, 14:35”. */
export const dateTimeDm = make({ day: "2-digit", month: "2-digit", ...HM });
/** „9.12.2026, 14:35”. */
export const dateTimeNumeric = make({ day: "numeric", month: "numeric", year: "numeric", ...HM });
/** „środa” / „śr.” — sam dzień tygodnia. */
export const weekdayLong = make({ weekday: "long" });
/** „gru” — sam miesiąc skrótem. */
export const monthShort = make({ month: "short" });
/** „śr., 9.12”. */
export const dateWdNum = make({ weekday: "short", day: "numeric", month: "numeric" });
/** „śr., 09.12”. */
export const dateWdDm = make({ weekday: "short", day: "2-digit", month: "2-digit" });
/** „śr., 9 gru, 14:35”. */
export const dateTimeWdMon = make({ weekday: "short", day: "numeric", month: "short", ...HM });
/** „9 gru 2026, 14:35” w stylu `medium`/`short` (pola własne typu data). */
export const dateTimeMedium = (at: number | Date): string => MEDIUM_SHORT.format(at);
const MEDIUM_SHORT = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium", timeStyle: "short" });
/** Dzień tygodnia, dzień i miesiąc słownie; rok tylko gdy `withYear`. */
export const dateWeekdayLongY = (at: number | Date, withYear: boolean): string => (withYear ? make({ weekday: "long", day: "numeric", month: "long", year: "numeric" })(at) : dateWeekdayLong(at));
/** Jak {@link dateWeekdayLongY}, ale dzień tygodnia i miesiąc skrótem. */
export const dateWeekdayShortY = (at: number | Date, withYear: boolean): string => make({ weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) })(at);
