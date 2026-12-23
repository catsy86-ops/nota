import { extraOf } from "@/lib/extraFields";
/**
 * Dieta: dziennik posiłków (opis, godzina, kalorie, białko) i cele dzienne.
 * Czysta logika bez Yjs i bez React. Wejście z dokumentu, kopii i peera przechodzi przez czyszczenie,
 * więc śmieci nie wywracają widoku.
 */

export const DIET_TEXT_MAX = 200;
/** Wartości odżywcze na posiłek: zakres rozsądny, nie dietetyczny. */
export const DIET_KCAL_MAX = 10_000;
export const DIET_PROTEIN_MAX = 1_000;
/** Limit posiłków w dokumencie — zabezpieczenie przed zalaniem. */
export const DIET_MAX_MEALS = 5_000;
/** C4.1 Ulubione posiłki: tyle pigułek mieści się nad „ostatnimi” bez przewijania. */
export const DIET_MAX_FAVORITES = 12;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface Meal {
  id: string;
  /** Dzień `YYYY-MM-DD`, lokalny. */
  day: string;
  /** Godzina posiłku „HH:MM”; brak = bez godziny. */
  time?: string;
  /** Co zjedzono, zapisane słowami. */
  text: string;
  /** Kalorie w kcal; brak = nieznane (posiłek liczy się do listy, nie do sumy). */
  kcal?: number;
  /** Białko w gramach; brak = nieznane. */
  protein?: number;
  created: number;
  /** Pola nowszej wersji (D1.1) — do zapisu, nie do interfejsu. */
  extra?: Record<string, unknown>;
}

export interface DietGoals {
  kcal?: number;
  protein?: number;
  extra?: Record<string, unknown>;
}

/** Wartość liczbowa w zakresie `[0, max]`, zaokrąglona; inaczej `undefined`. */
export function cleanAmount(v: unknown, max: number): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) return undefined;
  return Math.round(v);
}

/** Jak `cleanAmount`, ale z jednym miejscem po przecinku (białko: 12,5 g). */
export function cleanDecimal(v: unknown, max: number): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) return undefined;
  return Math.round(v * 10) / 10;
}

/** Wejście → posiłek; `null` gdy brakuje id, poprawnego dnia albo opisu. */
export function cleanMeal(raw: unknown): Meal | null {
  const m = raw as Partial<Meal> | null;
  if (!m || typeof m !== "object") return null;
  if (typeof m.id !== "string" || !m.id || m.id.length > 64) return null;
  if (typeof m.day !== "string" || !DAY_RE.test(m.day)) return null;
  if (typeof m.text !== "string" || !m.text.trim()) return null;
  const time = typeof m.time === "string" && TIME_RE.test(m.time) ? m.time : undefined;
  const kcal = cleanAmount(m.kcal, DIET_KCAL_MAX);
  const protein = cleanDecimal(m.protein, DIET_PROTEIN_MAX);
  return {
    id: m.id,
    day: m.day,
    text: m.text.trim().slice(0, DIET_TEXT_MAX),
    created: typeof m.created === "number" && Number.isFinite(m.created) ? m.created : 0,
    ...(time ? { time } : {}),
    ...(kcal !== undefined ? { kcal } : {}),
    ...(protein !== undefined ? { protein } : {}),
    ...withExtra(m, MEAL_KNOWN),
  };
}

const MEAL_KNOWN = ["id", "day", "time", "text", "kcal", "protein", "created"] as const;
export const GOALS_KNOWN = ["kcal", "protein"] as const;
const withExtra = (raw: object, known: readonly string[]) => { const extra = extraOf(raw, known); return extra ? { extra } : {}; };

/** Cele: tylko poprawne liczby; pusty obiekt = brak celów. */
export function cleanGoals(raw: unknown): DietGoals {
  const g = raw as Partial<DietGoals> | null;
  if (!g || typeof g !== "object") return {};
  const kcal = cleanAmount(g.kcal, DIET_KCAL_MAX);
  const protein = cleanDecimal(g.protein, DIET_PROTEIN_MAX);
  return { ...(kcal !== undefined && kcal > 0 ? { kcal } : {}), ...(protein !== undefined && protein > 0 ? { protein } : {}), ...withExtra(g, GOALS_KNOWN) };
}

/** Kolejność dnia: wg godziny, posiłki bez godziny na końcu, potem wg czasu dodania. */
export function byMealOrder(a: Meal, b: Meal): number {
  if (a.time && b.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
  if (a.time && !b.time) return -1;
  if (!a.time && b.time) return 1;
  return a.created - b.created;
}

export interface DaySummary {
  day: string;
  meals: number;
  /** Suma kcal tylko z posiłków, które mają wartość. */
  kcal: number;
  /** Ile posiłków ma podaną kalorię (żeby sumę dało się ocenić). */
  kcalKnown: number;
  protein: number;
  proteinKnown: number;
}

/** Podsumowanie jednego dnia z listy posiłków. */
export function summarizeDay(meals: readonly Meal[], day: string): DaySummary {
  const s: DaySummary = { day, meals: 0, kcal: 0, kcalKnown: 0, protein: 0, proteinKnown: 0 };
  for (const m of meals) {
    if (m.day !== day) continue;
    s.meals++;
    if (m.kcal !== undefined) { s.kcal += m.kcal; s.kcalKnown++; }
    if (m.protein !== undefined) { s.protein = Math.round((s.protein + m.protein) * 10) / 10; s.proteinKnown++; }
  }
  return s;
}

/** Podsumowania ostatnich `days` dni, od najstarszego do `endDay` (włącznie). */
export function summarizeRange(meals: readonly Meal[], endDay: string, days: number, addDays: (key: string, n: number) => string): DaySummary[] {
  const out: DaySummary[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(summarizeDay(meals, addDays(endDay, -i)));
  return out;
}

/**
 * C4.4 Średnia z dni z wpisami (dzień bez posiłków nie zaniża średniej): kcal z dni z podanymi kaloriami, białko
 * z dni z podanym białkiem, zaokrąglone. `null` — żaden dzień nie ma wartości.
 */
export function rangeAverage(days: readonly DaySummary[]): { kcal: number | null; protein: number | null; days: number } | null {
  const withKcal = days.filter((d) => d.kcalKnown > 0);
  const withProtein = days.filter((d) => d.proteinKnown > 0);
  if (withKcal.length === 0 && withProtein.length === 0) return null;
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return { kcal: avg(withKcal.map((d) => d.kcal)), protein: avg(withProtein.map((d) => d.protein)), days: Math.max(withKcal.length, withProtein.length) };
}

/** C4.3 Zakres białka 1,6–2,2 g na kg masy ciała i środek (1,8 g/kg) do przyjęcia jako cel; gramy całkowite. */
export function proteinRangeFor(kg: number): { min: number; max: number; mid: number } | null {
  if (!Number.isFinite(kg) || kg <= 0) return null;
  return { min: Math.round(kg * 1.6), max: Math.round(kg * 2.2), mid: Math.round(kg * 1.8) };
}

/** Posiłek do szybkiego powtórzenia: sam opis i wartości, bez dnia i godziny. */
export type MealTemplate = Pick<Meal, "text" | "kcal" | "protein">;

/** Klucz „tego samego posiłku”: opis bez wielkości liter i nadmiarowych spacji. */
export const mealKey = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Ćwiczenia 2.4: ostatnie różne posiłki, najnowszy pierwszy. „Różne” po opisie bez wielkości liter
 * i nadmiarowych spacji — „Owsianka” i „owsianka ” to ten sam posiłek; zostaje jego najnowszy wpis.
 * Opisy z `skip` (C4.1: przypięte ulubione) pomijamy — są już wyżej.
 */
export function recentMeals(meals: readonly Meal[], limit = 5, skip: ReadonlySet<string> = new Set()): MealTemplate[] {
  const seen = new Set<string>(skip);
  const out: MealTemplate[] = [];
  for (const m of [...meals].sort((a, b) => b.created - a.created)) {
    const key = mealKey(m.text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text: m.text, ...(m.kcal !== undefined ? { kcal: m.kcal } : {}), ...(m.protein !== undefined ? { protein: m.protein } : {}) });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Ćwiczenia 2.4, „Powtórz wczoraj”: posiłki dnia `from` jako nowe wpisy na dzień `to`, z tymi samymi godzinami.
 * CW5: posiłek, który w dniu `to` już jest (ten sam opis), pomijamy — sztuka za sztukę, więc dwie wczorajsze kawy
 * przy jednej dzisiejszej dodają jeszcze jedną.
 */
export function repeatDayInputs(meals: readonly Meal[], from: string, to: string): { text: string; day: string; time?: string; kcal?: number; protein?: number }[] {
  const present = new Map<string, number>();
  for (const m of meals) if (m.day === to) present.set(mealKey(m.text), (present.get(mealKey(m.text)) ?? 0) + 1);
  const missing = meals.filter((m) => m.day === from).sort(byMealOrder).filter((m) => {
    const left = present.get(mealKey(m.text)) ?? 0;
    if (left > 0) present.set(mealKey(m.text), left - 1);
    return left === 0;
  });
  return missing.map((m) => ({
    text: m.text,
    day: to,
    ...(m.time ? { time: m.time } : {}),
    ...(m.kcal !== undefined ? { kcal: m.kcal } : {}),
    ...(m.protein !== undefined ? { protein: m.protein } : {}),
  }));
}

/** C4.1 Ulubiony posiłek: opis i wartości do zapisu jednym stuknięciem. */
export interface MealFavorite extends MealTemplate {
  /** `f-` + skrót klucza opisu — ten sam posiłek przypięty na dwóch telefonach daje jeden wpis po scaleniu. */
  id: string;
  created: number;
  extra?: Record<string, unknown>;
}

const FAVORITE_KNOWN = ["id", "text", "kcal", "protein", "created"] as const;

/** Id ulubionego z opisu (FNV-1a 32 bit, szesnastkowo): deterministyczne, bez losowania. */
export function favoriteId(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of mealKey(text)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `f-${h.toString(16).padStart(8, "0")}`;
}

/** Wejście → ulubiony; `null` gdy brakuje id albo opisu. */
export function cleanFavorite(raw: unknown): MealFavorite | null {
  const f = raw as Partial<MealFavorite> | null;
  if (!f || typeof f !== "object") return null;
  if (typeof f.id !== "string" || !f.id || f.id.length > 64) return null;
  if (typeof f.text !== "string" || !f.text.trim()) return null;
  const kcal = cleanAmount(f.kcal, DIET_KCAL_MAX);
  const protein = cleanDecimal(f.protein, DIET_PROTEIN_MAX);
  return {
    id: f.id,
    text: f.text.trim().slice(0, DIET_TEXT_MAX),
    created: typeof f.created === "number" && Number.isFinite(f.created) ? f.created : 0,
    ...(kcal !== undefined ? { kcal } : {}),
    ...(protein !== undefined ? { protein } : {}),
    ...withExtra(f, FAVORITE_KNOWN),
  };
}
