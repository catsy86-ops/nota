import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { cleanAmount, round2 } from "./billing";

/**
 * „Moja stawka” (B3 planu `docs/plan-praca-branze-2026-12-24.md`): z zarobku na godzinę robi stawkę dla klienta.
 *
 *   (zarobek × (1 + składki) + koszty firmy na godzinę) ÷ część czasu, za którą płaci klient
 *
 * Koszty i czas podaje się miesięcznie, bo tak się je zna: „auto i narzędzia 2000 zł”, „pracuję 168 h, klient płaci
 * za 120”. Aplikacja niczego nie zgaduje — puste pole znaczy „nie liczę tego”, a nie zero wpisane za użytkownika.
 */
export interface RateInput {
  /** Zarobek za godzinę, brutto (zł). */
  wage?: number;
  /** Składki ponad brutto (%). */
  contributions?: number;
  /** Koszty firmy na miesiąc (zł). */
  costs?: number;
  /** Godziny pracy w miesiącu. */
  hours?: number;
  /** Z tego godziny, za które płaci klient. */
  paidHours?: number;
}

/** Składki pracodawcy na etacie w 2026, przy przeciętnej składce wypadkowej (%). */
export const EMPLOYER_CONTRIBUTIONS = 20.48;
export const CONTRIBUTIONS_YEAR = 2026;

/** Badanie GUS, z którego są `wages` w paczkach branż. */
export const GUS_SURVEY = "GUS, październik 2024";

/** Godzin w najdłuższym miesiącu — więcej to pomyłka w polu. */
export const MONTH_HOURS_MAX = 744;

const RATE_KEYS = ["wage", "contributions", "costs", "hours", "paidHours"] as const satisfies readonly (keyof RateInput)[];

export const DEFAULT_RATE_INPUT: RateInput = { contributions: EMPLOYER_CONTRIBUTIONS };

/** Dowolny zapis → poprawne pola; śmieci i liczby spoza zakresu odpadają. */
export function cleanRateInput(raw: unknown): RateInput {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: RateInput = {};
  for (const key of RATE_KEYS) {
    const n = cleanAmount(r[key], true);
    if (n === undefined) continue;
    if (key === "contributions" && n > 100) continue;
    if ((key === "hours" || key === "paidHours") && (n === 0 || n > MONTH_HOURS_MAX)) continue;
    out[key] = n;
  }
  return out;
}

export interface RateResult {
  /** Godzina pracy ze składkami. */
  withContributions: number;
  /** Koszty firmy na godzinę; 0, gdy nie podano kosztów albo godzin. */
  costsPerHour: number;
  /** Stawka dla klienta (zł/h). */
  rate: number;
  /** Czego brakuje, żeby wynik był pełną stawką, a nie samym kosztem godziny. */
  missing: ("costs" | "time")[];
}

/** `null` = bez zarobku nie ma czego liczyć. Płatnych godzin nie może być więcej niż przepracowanych. */
export function computeRate(input: RateInput): RateResult | null {
  const { wage, contributions = 0, costs, hours, paidHours } = input;
  if (!wage) return null;
  const withContributions = wage * (1 + contributions / 100);
  const costsPerHour = costs !== undefined && hours !== undefined ? costs / hours : 0;
  const share = hours !== undefined && paidHours !== undefined ? Math.min(1, paidHours / hours) : 1;
  const missing: RateResult["missing"] = [];
  if (costs === undefined || hours === undefined) missing.push("costs");
  if (hours === undefined || paidHours === undefined) missing.push("time");
  return {
    withContributions: round2(withContributions),
    costsPerHour: round2(costsPerHour),
    rate: round2((withContributions + costsPerHour) / share),
    missing,
  };
}

/** Najniższa stawka godzinowa na zleceniu w danym roku; `undefined` = tej wersji aplikacji nieznana. */
const MIN_HOURLY: Readonly<Record<string, number>> = { "2026": 31.4, "2027": 32.3 };
export const minHourly = (day: string): number | undefined => MIN_HOURLY[day.slice(0, 4)];

/** Na urządzeniu, jak nazwa firmy: to rachunek osoby, nie budowy. Wchodzi do kopii ustawień. */
export const rateInputStore = createPersistedStore<RateInput>(PRACA.myRate, DEFAULT_RATE_INPUT, {
  merge: (_def, stored) => cleanRateInput(stored),
});
