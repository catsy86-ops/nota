import { dayKey } from "@/lib/reminderOccurrences";
import type { GeoPoint } from "./geo";
import type { JournalEntry } from "./journalEntry";
import { entrySiteId } from "./siteKey";

/**
 * P2.6 Pogoda we wpisie (decyzja PB-2: domyślnie wyłączona). Dla wpisów z ostatnich dni na budowach z zapisaną
 * lokalizacją pobieramy z Open-Meteo (bez klucza) godzinowe temperatury i opad z dnia wpisu (i następnego — opad
 * godziny 23 jest w znaczniku północy) i wpisujemy do wpisu wartości z jego godziny. To dane modelu pogodowego, nie pomiar
 * na budowie. Współrzędne są zaokrąglane do 0,05° (ok. 5 km; siatki modeli mają 1–11 km), zanim wyjdą z telefonu.
 * Wpis dostaje pogodę dopiero, gdy jego godzina się skończyła (opad to suma tej godziny). Czyste funkcje; sieć i zapis
 * robi `WeatherFill.tsx`. Dane: Open-Meteo.com, CC BY 4.0 (`WEATHER_CREDIT`).
 */

export const WEATHER_HOST = "https://api.open-meteo.com";
/** Wpisy starsze niż tyle dni nie dostają pogody. */
export const WEATHER_DAYS_BACK = 3;
/** Najwięcej zapytań na jedno przejście (budowa × dzień) — limit przy dużym imporcie albo wielu budowach. */
export const WEATHER_JOBS_MAX = 10;
/** Uznanie autorstwa wymagane licencją danych (CC BY 4.0). */
export const WEATHER_CREDIT = "Dane pogodowe: Open-Meteo.com (CC BY 4.0), model pogodowy — nie pomiar na budowie.";

const round05 = (v: number) => Math.round(v * 20) / 20;
function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const n = new Date(y, m - 1, d + 1);
  return [n.getFullYear(), String(n.getMonth() + 1).padStart(2, "0"), String(n.getDate()).padStart(2, "0")].join("-");
}

/** Adres zapytania: jeden dzień, godzinowo, czas uniksowy (strefa i zmiana czasu bez znaczenia). */
export function weatherUrl(geo: Pick<GeoPoint, "lat" | "lng">, day: string): string {
  const q = new URLSearchParams({
    latitude: String(round05(geo.lat)),
    longitude: String(round05(geo.lng)),
    hourly: "temperature_2m,precipitation",
    start_date: day,
    end_date: nextDay(day),
    timeformat: "unixtime",
    timezone: "auto",
  });
  return `${WEATHER_HOST}/v1/forecast?${q}`;
}

export interface WeatherSeries {
  /** Początek godziny (ms). */
  times: number[];
  temps: (number | null)[];
  /** Opad z godziny kończącej się w `times[i]` (tak liczy Open-Meteo) [mm]. */
  rain: (number | null)[];
}

/** Odpowiedź API → szereg albo `null`, gdy kształt się nie zgadza. */
export function parseWeather(raw: unknown): WeatherSeries | null {
  const h = (raw as { hourly?: { time?: unknown; temperature_2m?: unknown; precipitation?: unknown } } | null)?.hourly;
  if (!h || !Array.isArray(h.time) || !Array.isArray(h.temperature_2m) || !Array.isArray(h.precipitation)) return null;
  if (h.time.length === 0 || h.time.length > 48 || h.temperature_2m.length !== h.time.length || h.precipitation.length !== h.time.length) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const times = h.time.map((t) => (typeof t === "number" && Number.isFinite(t) ? t * 1000 : NaN));
  if (times.some(Number.isNaN)) return null;
  return { times, temps: h.temperature_2m.map(num), rain: h.precipitation.map(num) };
}

/** Temperatura z pełnej godziny wpisu i opad z godziny, w której wpis powstał; `null` poza szeregiem albo bez danych. */
export function weatherAt(s: WeatherSeries, at: number): { wTemp: number; wRain: number } | null {
  let i = -1;
  for (let k = 0; k < s.times.length; k++) if (s.times[k] <= at) i = k;
  if (i < 0 || at - s.times[i] >= 3_600_000) return null;
  const t = s.temps[i];
  // Opad w `times[i + 1]` to suma z godziny [times[i], times[i + 1]) — tej, w której jest wpis. Bez niego nic nie zgadujemy.
  const p = s.rain[i + 1];
  if (t === null || p === null || p === undefined) return null;
  return { wTemp: Math.round(t * 10) / 10, wRain: Math.round(p * 10) / 10 };
}

export interface WeatherJob {
  siteId: string;
  day: string;
  geo: GeoPoint;
  ids: string[];
}

/**
 * Co pobrać: wpisy bez pogody z ostatnich `WEATHER_DAYS_BACK` dni na budowach z lokalizacją, których godzina już się
 * skończyła (wpis sprzed co najmniej 2 h), pogrupowane po budowie i dniu, najwyżej `WEATHER_JOBS_MAX`.
 * `skip` — klucze `budowa|dzień`, których w tej sesji już próbowano.
 */
export function weatherJobs(
  journal: readonly JournalEntry[],
  sites: Readonly<Record<string, { geo?: GeoPoint } | undefined>>,
  now: number,
  skip: ReadonlySet<string> = new Set(),
): WeatherJob[] {
  const from = now - WEATHER_DAYS_BACK * 86_400_000;
  const jobs = new Map<string, WeatherJob>();
  for (const e of journal) {
    if (e.wTemp !== undefined || e.at > now - 2 * 3_600_000 || e.at < from) continue;
    const siteId = entrySiteId(e);
    const geo = siteId ? sites[siteId]?.geo : undefined;
    if (!siteId || !geo) continue;
    const day = dayKey(e.at);
    const key = `${siteId}|${day}`;
    if (skip.has(key)) continue;
    const job = jobs.get(key);
    if (job) job.ids.push(e.id); else jobs.set(key, { siteId, day, geo, ids: [e.id] });
  }
  return [...jobs.values()].slice(0, WEATHER_JOBS_MAX);
}

/** „4,5°C · 0,2 mm” — do wiersza wpisu i PDF dziennika. */
export const weatherLabel = (w: { wTemp: number; wRain: number }) =>
  `${w.wTemp.toLocaleString("pl-PL")}°C · ${w.wRain > 0 ? `${w.wRain.toLocaleString("pl-PL")} mm` : "bez opadu"}`;
