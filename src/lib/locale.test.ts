import { format, formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as f from "./dateFormat";
import { dateFnsLocale, fromNow } from "./dateFnsLocale";
import { appLocale, compareText, decimalText, formatDate, formatNumber, pluralRules } from "./locale";
import { formatNoteDate } from "./noteDate";
import { pluralPl } from "./plural";
import { formatReminderShort } from "./reminderTime";
import { weekRangeLabel } from "./week";
import { dayCellLabel } from "./calendarDayCell";
import { monthFitnessText } from "./fitnessMonth";

// Krok 57: wynik po polsku ma być identyczny co do znaku z zapisem sprzed przeniesienia, także spacje nierozdzielające.
// Po lewej nowa funkcja, po prawej dosłownie dawny kod.

/** Każdy dzień dwóch lat o różnych godzinach (z północą i zmianą czasu) oraz daty skrajne. */
const DATES = [
  ...Array.from({ length: 731 }, (_, i) => new Date(2026, 0, 1 + i, (i * 7) % 24, (i * 13) % 60, (i * 29) % 60)),
  new Date(2026, 5, 1, 0, 0, 0), new Date(2026, 2, 29, 1, 59), new Date(2026, 2, 29, 3, 0), new Date(2026, 9, 25, 2, 30),
  new Date(1999, 11, 31, 23, 59, 59), new Date(1970, 0, 1), new Date(2100, 1, 28, 12),
];
const same = (now: (d: Date) => string, before: (d: Date) => string) => expect(DATES.map(now)).toEqual(DATES.map(before));

describe("daty po polsku bez zmian", () => {
  const HM = { hour: "2-digit", minute: "2-digit" } as const;
  const INTL: [keyof typeof f, Intl.DateTimeFormatOptions][] = [
    ["dateWeekdayLong", { weekday: "long", day: "numeric", month: "long" }],
    ["dateMonthYear", { month: "long", year: "numeric" }],
    ["dateLong", { day: "numeric", month: "long", year: "numeric" }],
    ["dateLocal", {}],
    ["dateDMonY", { day: "numeric", month: "short", year: "numeric" }],
    ["dateDMon", { day: "numeric", month: "short" }],
    ["dateDMnum", { day: "numeric", month: "numeric" }],
    ["dateTimeDMon", { day: "numeric", month: "short", ...HM }],
    ["dateTimeLongY", { day: "numeric", month: "long", year: "numeric", ...HM }],
    ["dateTimeLong", { day: "numeric", month: "long", ...HM }],
    ["dateTimeDm", { day: "2-digit", month: "2-digit", ...HM }],
    ["dateTimeNumeric", { day: "numeric", month: "numeric", year: "numeric", ...HM }],
    ["weekdayLong", { weekday: "long" }],
    ["monthShort", { month: "short" }],
    ["dateWdNum", { weekday: "short", day: "numeric", month: "numeric" }],
    ["dateWdDm", { weekday: "short", day: "2-digit", month: "2-digit" }],
    ["dateTimeWdMon", { weekday: "short", day: "numeric", month: "short", ...HM }],
    ["dateTimeMedium", { dateStyle: "medium", timeStyle: "short" }],
  ];
  it.each(INTL)("%s jak Intl pl-PL", (name, options) => {
    const old = new Intl.DateTimeFormat("pl-PL", options);
    same(f[name] as (d: Date) => string, (d) => old.format(d));
  });

  it("dzień tygodnia z rokiem i bez", () => {
    same((d) => f.dateWeekdayLongY(d, true), (d) => d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
    same((d) => f.dateWeekdayShortY(d, true), (d) => d.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
    same((d) => f.dateWeekdayShortY(d, false), (d) => d.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short" }));
  });

  it("data kopii jak toLocaleString, także gdy plik ma złą datę", () => {
    same(f.dateTimeFull, (d) => d.toLocaleString("pl-PL"));
    expect(f.dateTimeFull(NaN)).toBe(new Date(NaN).toLocaleString("pl-PL"));
  });

  it("zapisy, które robił date-fns", () => {
    const old = (pattern: string) => (d: Date) => format(d, pattern, { locale: pl });
    same(f.dateDmHm, old("dd.MM HH:mm"));
    same((d) => f.dateWeekdayLongY(d, true), old("EEEE, d MMMM yyyy"));
    same((d) => `${f.dateLong(d)}, ${f.timeHm(d)}`, old("d MMMM yyyy, HH:mm"));
    same((d) => `${f.dateDMonY(d)}, ${f.timeHm(d)}`, old("d MMM yyyy, HH:mm"));
    same(f.dateDMonth, old("d MMMM"));
    same(f.monthLong, old("LLLL"));
    const now = new Date(2020, 5, 15);
    same((d) => formatNoteDate(d.getTime(), now), old("d MMM yyyy, HH:mm"));
    same((d) => formatNoteDate(d.getTime(), new Date(d.getFullYear(), (d.getMonth() + 6) % 12, 15)), old("d MMM, HH:mm"));
    same((d) => formatReminderShort(d.getTime(), now), old("d MMM, HH:mm"));
    same((d) => dayCellLabel({ day: d, today: false, terms: 0 }), (d) => `${old("EEEE, d MMMM yyyy")(d)}, brak terminów`);
  });

  it("zakres tygodnia i nazwa miesiąca w Ćwiczeniach", () => {
    expect(weekRangeLabel("2026-10-05")).toBe("5–11 października 2026");
    expect(weekRangeLabel("2026-09-28")).toBe("28 września – 4 października 2026");
    expect(weekRangeLabel("2026-12-28")).toBe("28 grudnia 2026 – 3 stycznia 2027");
    const title = (month: string) => monthFitnessText({ month, trainingDays: 0, records: 0, avgKcal: null, avgProtein: null, dietDays: 0, weightFrom: null, weightTo: null }).split("\n")[0];
    const names = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
    names.forEach((name, i) => expect(title(`2026-${String(i + 1).padStart(2, "0")}`)).toBe(`Ćwiczenia — ${name} 2026`));
    expect(title("2026-13")).toBe("Ćwiczenia — 2026-13 2026");
  });

  it("„3 minuty temu” i język kalendarza", () => {
    for (const ago of [5_000, 180_000, 3_600_000, 200_000_000, -90_000_000]) {
      const at = Date.now() - ago;
      expect(fromNow(at)).toBe(formatDistanceToNow(at, { locale: pl, addSuffix: true }));
    }
    expect(dateFnsLocale()).toBe(pl);
  });
});

describe("liczby po polsku bez zmian", () => {
  const NUMBERS = [0, 0.05, 1, 1.25, 1.45, 9.95, 999.9, 1234.5, 9999.95, 10000, 12345.67, 1234567.891, -3.5];
  it("separator tysięcy i miejsca po przecinku co do znaku", () => {
    for (const o of [undefined, { maximumFractionDigits: 1 }, { minimumFractionDigits: 2, maximumFractionDigits: 2 }]) {
      expect(NUMBERS.map((n) => formatNumber(n, o))).toEqual(NUMBERS.map((n) => n.toLocaleString("pl-PL", o)));
    }
    expect(formatNumber(12345.5)).toBe("12\u00a0345,5");
  });

  it("decimalText jak zamiana kropki na przecinek", () => {
    const texts = [...NUMBERS, 1e21, 1e-7, "12.0", "7"];
    expect(texts.map((n) => decimalText(n))).toEqual(texts.map((n) => String(n).replace(".", ",")));
  });
});

describe("kolejność i odmiana po polsku bez zmian", () => {
  const WORDS = ["żaba", "Zebra", "źrebak", "łazienka", "lampa", "Ława", "a", "ą", "B", "pok. 10", "pok. 9", "ć", "c", "", "b-1", "b 1", "Ó", "o"];
  it.each([[undefined], [{ sensitivity: "base" }], [{ numeric: true, sensitivity: "base" }]] as [Intl.CollatorOptions | undefined][])("compareText %j", (o) => {
    for (const a of WORDS) for (const b of WORDS) expect(Math.sign(compareText(a, b, o))).toBe(Math.sign(a.localeCompare(b, "pl", o)));
  });

  it("toLowerCase zamiast toLocaleLowerCase(\"pl\")", () => {
    const text = "ZAŻÓŁĆ GĘŚLĄ JAŹŃ İI ẞ Σ";
    expect(text.toLowerCase()).toBe(text.toLocaleLowerCase("pl"));
  });

  it("pluralPl zgadza się z regułami Intl dla liczb całkowitych", () => {
    const form = { one: "jeden", few: "kilka", many: "wiele" } as Record<string, string>;
    for (let n = 0; n <= 1200; n++) expect(pluralPl(n, ["jeden", "kilka", "wiele"])).toBe(form[pluralRules(undefined, "pl").select(n)]);
  });
});

describe("język", () => {
  afterEach(() => vi.restoreAllMocks());

  it("na razie zawsze polski, inne tylko na żądanie", () => {
    expect(appLocale()).toBe("pl");
    const at = new Date(2026, 11, 9, 14, 5);
    const long = { day: "numeric", month: "long", year: "numeric" } as const;
    expect(formatDate(at, long, "de")).toBe("9. Dezember 2026");
    expect(formatDate(at, long, "en")).toBe("9 December 2026");
    expect(formatNumber(12345.5, undefined, "de")).toBe("12.345,5");
    expect(decimalText(1.5, "en")).toBe("1.5");
    expect(["Zug", "Ärmel", "Bad"].sort((a, b) => compareText(a, b, undefined, "de"))).toEqual(["Ärmel", "Bad", "Zug"]);
  });

  it("formater powstaje raz na zestaw opcji", () => {
    const Real = Intl.DateTimeFormat;
    const made = vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (tag, options) { return new Real(tag, options); });
    const o = { weekday: "narrow", year: "2-digit" } as const;
    for (let i = 0; i < 5; i++) formatDate(DATES[i], o);
    expect(made).toHaveBeenCalledTimes(1);
  });

  it("po zmianie strefy w otwartej aplikacji godzina jest nowa, choć formater ten sam", () => {
    const at = new Date(Date.UTC(2026, 5, 1, 12, 0));
    const o = { hour: "2-digit", minute: "2-digit" } as const;
    const offset = vi.spyOn(Date.prototype, "getTimezoneOffset");
    offset.mockReturnValue(-120);
    expect(formatDate(at, o)).toBe("14:00");
    offset.mockReturnValue(-60);
    expect(formatDate(at, o)).toBe("13:00");
  });
});
