/**
 * Język aplikacji i formatery `Intl` (krok 57 planu języków). Jedyne miejsce, które wie, w jakim języku pokazać datę,
 * liczbę i kolejność alfabetyczną. Na razie zawsze polski; przełącznik zmieni tylko `appLocale`.
 *
 * Język dokumentu dla klienta to osobny wybór (`study/docLang.ts`) i nie zależy od języka aplikacji.
 * Klucze danych, pliki CSV i nazwy plików też nie mogą od niego zależeć.
 */
export type Locale = "pl" | "de" | "en";

const TAG: Readonly<Record<Locale, string>> = { pl: "pl-PL", de: "de-DE", en: "en-GB" };

export const appLocale = (): Locale => "pl";

/** Formater na język i zestaw opcji, tworzony przy pierwszym użyciu: konstruktory `Intl` są wielokrotnie wolniejsze niż `format`. */
function cached<O, F>(create: (tag: string, options?: O) => F) {
  const made = new Map<string, F>();
  return (options?: O, locale: Locale = appLocale()): F => {
    const key = options ? locale + JSON.stringify(options) : locale;
    let f = made.get(key);
    if (f === undefined) made.set(key, (f = create(TAG[locale], options)));
    return f;
  };
}

const dateTimeFormat = cached((tag, o?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, o));
const numberFormat = cached((tag, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat(tag, o));
const collator = cached((tag, o?: Intl.CollatorOptions) => new Intl.Collator(tag, o));
export const pluralRules = cached((tag, o?: Intl.PluralRulesOptions) => new Intl.PluralRules(tag, o));

/**
 * Data w czasie lokalnym urządzenia. Formater z pamięci zapamiętałby strefę z chwili utworzenia, więc po zmianie strefy
 * w otwartej aplikacji pokazywałby starą godzinę. Dlatego liczy w UTC, a przesunięcie strefy dodajemy za każdym razem.
 */
export function formatDate(at: number | Date, options: Intl.DateTimeFormatOptions, locale?: Locale): string {
  const d = new Date(at);
  return dateTimeFormat({ ...options, timeZone: "UTC" }, locale).format(d.getTime() - d.getTimezoneOffset() * 60_000);
}

/** Liczba z separatorem tysięcy i znakiem dziesiętnym języka: „12 345,5”. */
export const formatNumber = (n: number, options?: Intl.NumberFormatOptions, locale?: Locale): string => numberFormat(options, locale).format(n);

/** Gotowy zapis liczby („1.5”, wynik `toFixed`) ze znakiem dziesiętnym języka. Bez zaokrąglania i separatora tysięcy. */
export const decimalText = (n: number | string, locale?: Locale): string =>
  String(n).replace(".", numberFormat(undefined, locale).formatToParts(0.5).find((p) => p.type === "decimal")?.value ?? ".");

/** Kolejność alfabetyczna w języku aplikacji, do list na ekranie. Klucze dni i identyfikatory porównuj bez języka. */
export const compareText = (a: string, b: string, options?: Intl.CollatorOptions, locale?: Locale): number => collator(options, locale).compare(a, b);
