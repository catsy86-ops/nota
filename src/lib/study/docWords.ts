import { dateDm, weekdayLong } from "@/lib/dateFormat";
import { formatIn, type Currency } from "@/lib/format/money";
import { pluralPl } from "@/lib/plural";
import { accuracyLabel, type GeoPoint } from "./geo";
import { metersLabel } from "./pipes";
import { testLine, type PressureTest } from "./pressureTest";
import type { DocLang, DocText } from "./docLang";

/**
 * Słowa i formaty dokumentu (raport, wycena, zamówienie) w jednym języku. Funkcje składające tekst dostają je
 * parametrem, domyślnie `PL_WORDS`, więc moduły rdzenia nie wciągają słownika (`docLang.ts`). Język obcy: `docWordsIn.ts`.
 */
export interface DocWords {
  lang: DocLang;
  /** Stały napis dokumentu. */
  t(text: DocText): string;
  /** Nazwa, która może być fabryczna (etap, zmiana, podpis zdjęcia) albo własna. */
  name(text: string): string;
  /** Tekst wpisany przez użytkownika: zostaje bez zmian. */
  own(text: string): string;
  /** Kształtka, rura, osprzęt, przewód. */
  material(name: string): string;
  /** Nagłówek działu materiału („Kształtki”, „Osprzęt”). */
  title(text: string): string;
  /** Pozycja wyceny: materiał, usługa z szablonu albo własna. */
  item(name: string): string;
  unit(unit: string): string;
  /** Ilość braku wpisana jako tekst: „5 szt.”. */
  amount(text: string): string;
  num(n: number): string;
  /** Kwota w walucie dokumentu; bez niej złote. */
  money(amount: number, currency?: Currency): string;
  metres(cm: number): string;
  /** Data bez roku. */
  dm(at: number): string;
  /** Klucz dnia → „środa, 14 października”. */
  day(key: string): string;
  /** Klucz dnia → pełna data. */
  dayFull(key: string): string;
  period(from: string, to: string): string;
  caption(text: string): string;
  test(t: PressureTest, system?: string): string;
  accuracy(p: GeoPoint): string;
  count(n: number, what: CountWord): string;
}

export type CountWord = "wpis" | "zdjęcie" | "nagranie" | "etap";

const MONTH_GEN = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

export const dateOfKey = (key: string): Date => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** „14 października 2026”, „7–14 października 2026”, „28 września – 3 października 2026”. */
export function periodLabel(from: string, to: string): string {
  const a = dateOfKey(from);
  const b = dateOfKey(to);
  const full = (d: Date) => `${d.getDate()} ${MONTH_GEN[d.getMonth()]} ${d.getFullYear()}`;
  if (from === to) return full(a);
  if (a.getFullYear() !== b.getFullYear()) return `${full(a)} – ${full(b)}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTH_GEN[a.getMonth()]} – ${full(b)}`;
  return `${a.getDate()}–${full(b)}`;
}

const COUNT: Record<CountWord, [string, string, string]> = {
  "wpis": ["wpis", "wpisy", "wpisów"],
  "zdjęcie": ["zdjęcie", "zdjęcia", "zdjęć"],
  "nagranie": ["nagranie", "nagrania", "nagrań"],
  "etap": ["etap", "etapy", "etapów"],
};

const same = (s: string) => s;

export const PL_WORDS: DocWords = {
  lang: "pl",
  t: same, name: same, own: same, material: same, title: same, item: same, unit: same, amount: same, caption: same,
  num: (n) => n.toLocaleString("pl-PL", { maximumFractionDigits: 2 }),
  money: (amount, currency) => formatIn(currency, amount),
  metres: metersLabel,
  dm: dateDm,
  day: (key) => { const d = dateOfKey(key); return `${weekdayLong(d)}, ${d.getDate()} ${MONTH_GEN[d.getMonth()]}`; },
  dayFull: (key) => key.split("-").reverse().join("."),
  period: periodLabel,
  test: testLine,
  accuracy: accuracyLabel,
  count: (n, what) => `${n} ${pluralPl(n, COUNT[what])}`,
};
