import type { PlanCalibration } from "./model";

/**
 * Skala z rysunku (P3 planu końcowego): „1:50” w tekście strony PDF. Propozycja — użytkownik ją potwierdza w panelu
 * „Skala”, a zapisuje się jako zwykła kalibracja (`PlanCalibration`) w obecnym kształcie.
 */

/** Metry na punkt PDF (1/72 cala). */
const METERS_PER_PT = 0.0254 / 72;
const DENOM_MIN = 1;
const DENOM_MAX = 5000;

/** „1:50”, „1 : 100” — bez części innych liczb (np. „21:50”, „1:50,5”, godzin „11:30”); przecinek i kropka po skali nie przeszkadzają. */
const SCALE_RE = /(?<!\d|\d[.,:/])1\s*:\s*(\d{1,5})(?!\d|:|[.,/]\d)/g;
/** Słowo „skala”/„scale”/„M” tuż przed liczbą — taki zapis wygrywa z przypadkowym „1:20” w opisie. */
const LABEL_RE = /(?:skal[a-ząęóść]*|scale|\bm)\s*[:.]?\s*$/i;

/**
 * Mianownik skali z tekstu strony: najczęstszy z podpisanych („Skala 1:50”), a bez podpisu — najczęstszy w ogóle;
 * remis wygrywa pierwszy. `null`, gdy nie ma żadnego w zakresie 1–5000.
 */
export function parseScale(text: string): number | null {
  const labeled = new Map<number, number>();
  const all = new Map<number, number>();
  for (const m of text.matchAll(SCALE_RE)) {
    const d = Number(m[1]);
    if (!Number.isInteger(d) || d < DENOM_MIN || d > DENOM_MAX) continue;
    all.set(d, (all.get(d) ?? 0) + 1);
    if (LABEL_RE.test(text.slice(Math.max(0, m.index - 16), m.index))) labeled.set(d, (labeled.get(d) ?? 0) + 1);
  }
  const best = (counts: Map<number, number>) => {
    let out: number | null = null, n = 0;
    for (const [d, c] of counts) if (c > n) { out = d; n = c; }
    return out;
  };
  return best(labeled) ?? best(all);
}

/**
 * Kalibracja ze skali: odcinek wzdłuż górnej krawędzi rastra (cała szerokość strony) i jego długość w terenie.
 * Raster to strona w skali `imageW / pageW`, więc szerokość rastra odpowiada `pageW` punktom papieru.
 * `null`, gdy długość wyszłaby poza zakres kalibracji (do 10 km).
 */
export function scaleCalibration(denom: number, image: { w: number }, pageW: number, now: number = Date.now()): PlanCalibration | null {
  const meters = Math.round(pageW * METERS_PER_PT * denom * 1000) / 1000;
  if (!(meters > 0) || meters > 10_000 || image.w < 10) return null;
  return { a: { x: 0, y: 0 }, b: { x: image.w, y: 0 }, meters, at: now };
}
