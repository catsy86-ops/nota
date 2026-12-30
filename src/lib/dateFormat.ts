import { formatDate } from "@/lib/locale";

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

// Formaty słowne w języku aplikacji: jedna nazwa na zestaw opcji, formatery trzyma `locale.ts`.
const make = (o: Intl.DateTimeFormatOptions) => (at: number | Date): string => formatDate(at, o);
const HM = { hour: "2-digit", minute: "2-digit" } as const;

/** „środa, 9 grudnia” — nagłówki dnia. */
export const dateWeekdayLong = make({ weekday: "long", day: "numeric", month: "long" });

/** „grudzień 2026” — nagłówki miesiąca. */
export const dateMonthYear = make({ month: "long", year: "numeric" });

/** „9 grudnia 2026” — data w tekście i na wydrukach. */
export const dateLong = make({ day: "numeric", month: "long", year: "numeric" });

/** „9 grudnia”. */
export const dateDMonth = make({ day: "numeric", month: "long" });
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
/** „grudzień” — sam miesiąc. */
export const monthLong = make({ month: "long" });
/** „gru” — sam miesiąc skrótem. */
export const monthShort = make({ month: "short" });
/** „śr., 9.12”. */
export const dateWdNum = make({ weekday: "short", day: "numeric", month: "numeric" });
/** „śr., 09.12”. */
export const dateWdDm = make({ weekday: "short", day: "2-digit", month: "2-digit" });
/** „śr., 9 gru, 14:35”. */
export const dateTimeWdMon = make({ weekday: "short", day: "numeric", month: "short", ...HM });
/** „9 gru 2026, 14:35” w stylu `medium`/`short` (pola własne typu data). */
export const dateTimeMedium = make({ dateStyle: "medium", timeStyle: "short" });
/** „9.12.2026, 14:35:07” — chwila zapisu kopii. Pochodzi z pliku, więc zła data daje „Invalid Date” zamiast wyjątku. */
export const dateTimeFull = (at: number | Date): string => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? String(d) : formatDate(d, { day: "numeric", month: "numeric", year: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
};
/** „09.12 14:35” — dzienniki w Ustawieniach. */
export const dateDmHm = (at: number | Date): string => `${dateDm(at)} ${timeHm(at)}`;
/** Dzień tygodnia, dzień i miesiąc słownie; rok tylko gdy `withYear`. */
export const dateWeekdayLongY = (at: number | Date, withYear: boolean): string => (withYear ? formatDate(at, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : dateWeekdayLong(at));
/** Jak {@link dateWeekdayLongY}, ale dzień tygodnia i miesiąc skrótem. */
export const dateWeekdayShortY = (at: number | Date, withYear: boolean): string => formatDate(at, { weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
