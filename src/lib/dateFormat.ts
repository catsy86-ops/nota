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
