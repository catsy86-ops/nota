/**
 * C5.1: dane zdrowotne z telefonu (Health Connect, tylko w APK) — kroki i średnie tętno na dzień. Dane wrażliwe:
 * trzymane wyłącznie w `localStorage` tego urządzenia pod kluczem `sensitive` (`CWICZENIA.health`), więc nigdy w Yjs
 * (poszłyby przekaźnikiem i P2P na wszystkie urządzenia grupy), w kopii JSON ani w raporcie diagnostycznym.
 * Czyste funkcje; zapis w `store.ts`, odczyt z telefonu dopiero po dodaniu wtyczki natywnej (`docs/plan-zdrowie-c51.md`).
 */

export interface HealthDay {
  /** Dzień lokalny „RRRR-MM-DD”. */
  day: string;
  /** Liczba kroków w dniu; brak = nie odczytano. */
  steps?: number;
  /** Średnie tętno w dniu (uderzenia/min); brak = nie odczytano. */
  avgHr?: number;
}

export interface HealthState {
  /** Dni od najstarszego; najwyżej `HEALTH_DAYS_MAX`. */
  days: HealthDay[];
  /** Kiedy ostatnio odczytano z telefonu (ms); brak = nigdy. */
  syncedAt?: number;
}

export const HEALTH_DAYS_MAX = 30;
export const STEPS_MAX = 200_000;
export const HR_MIN = 20;
export const HR_MAX = 250;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const EMPTY_HEALTH: HealthState = { days: [] };

const realDay = (d: string) => { const t = new Date(`${d}T12:00:00Z`).getTime(); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d; };
const steps = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= STEPS_MAX ? Math.round(v) : undefined);
const hr = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= HR_MIN && v <= HR_MAX ? Math.round(v) : undefined);

function cleanDay(raw: unknown): HealthDay | null {
  const d = raw as Partial<HealthDay> | null;
  if (!d || typeof d !== "object" || typeof d.day !== "string" || !DAY_RE.test(d.day) || !realDay(d.day)) return null;
  const s = steps(d.steps);
  const h = hr(d.avgHr);
  if (s === undefined && h === undefined) return null;
  return { day: d.day, ...(s !== undefined ? { steps: s } : {}), ...(h !== undefined ? { avgHr: h } : {}) };
}

/** Stan z dowolnego wejścia (pamięć, wtyczka): zły kształt odpada, dni bez wartości znikają, dzień raz, najnowsze 30. */
export function cleanHealth(raw: unknown): HealthState | null {
  const s = raw as Partial<HealthState> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.days)) return null;
  return { days: mergeDays([], s.days.map(cleanDay).filter((d): d is HealthDay => d !== null)), ...(typeof s.syncedAt === "number" && Number.isInteger(s.syncedAt) && s.syncedAt > 0 && s.syncedAt <= Date.now() + 86_400_000 ? { syncedAt: s.syncedAt } : {}) };
}

/** Nowsze odczyty nadpisują dzień po dniu (pole po polu), wynik posortowany i przycięty do `HEALTH_DAYS_MAX` najnowszych. */
export function mergeDays(prev: readonly HealthDay[], incoming: readonly HealthDay[]): HealthDay[] {
  const byDay = new Map<string, HealthDay>();
  for (const d of [...prev, ...incoming]) byDay.set(d.day, { ...byDay.get(d.day), ...d });
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-HEALTH_DAYS_MAX);
}

export interface WeekSummary {
  /** Dni z odczytem kroków / tętna w oknie. */
  stepDays: number;
  hrDays: number;
  avgSteps: number | null;
  avgHr: number | null;
}

/** Średnie z ostatnich `n` dni kalendarza kończących się na `today` (liczą się tylko dni z odczytem). */
export function recentSummary(state: HealthState, today: string, n = 7): WeekSummary {
  const end = new Date(`${today}T12:00:00Z`).getTime();
  const from = new Date(end - (n - 1) * 86_400_000).toISOString().slice(0, 10);
  const window = state.days.filter((d) => d.day >= from && d.day <= today);
  const st = window.flatMap((d) => (d.steps !== undefined ? [d.steps] : []));
  const h = window.flatMap((d) => (d.avgHr !== undefined ? [d.avgHr] : []));
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return { stepDays: st.length, hrDays: h.length, avgSteps: avg(st), avgHr: avg(h) };
}
