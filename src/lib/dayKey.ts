/**
 * Fala 2.1 planu dopracowania: jedyny klucz dnia `YYYY-MM-DD` w czasie **lokalnym**. Składowe daty, nie UTC
 * (`toISOString` przesuwa dzień przy strefie przed lub za Greenwich) i nie dzielenie przez 24 h (zmiana czasu).
 */

const two = (n: number) => String(n).padStart(2, "0");

/** Lokalny dzień z daty albo znacznika czasu (domyślnie dziś). */
export function dayKey(at: number | Date = new Date()): string {
  const d = at instanceof Date ? at : new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Klucz dnia z rozbitych składowych (`month` 1–12) — bez tworzenia daty, więc bez przesunięć strefy. */
export function dayKeyOfParts(year: number, month: number, day: number): string {
  return `${year}-${two(month)}-${two(day)}`;
}
