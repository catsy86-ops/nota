import type { PlanPoint } from "./model";

/**
 * Porównanie wersji planu (plan końcowy P7): wyrównanie drugiego obrazu do bieżącego, różnica odcinków (rysunki
 * wektorowe: PDF, DXF) i różnica pikseli (zrzuty). Czyste funkcje — różnica pikseli liczy się w workerze.
 */
export type Mat = [number, number, number, number, number, number];

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];
export const apply = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const compose = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Domyślne wyrównanie: ten sam arkusz (ten sam rozmiar obrazu) — tożsamość; inaczej skala szerokości od rogu. */
export function defaultAlign(self: { w: number; h: number }, other: { w: number; h: number }): Mat {
  if (self.w === other.w && self.h === other.h) return IDENTITY;
  const s = self.w / other.w;
  return [s, 0, 0, s, 0, 0];
}

/**
 * Podobieństwo (obrót, skala, przesunięcie) przenoszące punkty `b1`, `b2` na `a1`, `a2` — ręczne wyrównanie z dwóch par.
 * `null`, gdy punkty `b` się pokrywają.
 */
export function similarity(b1: PlanPoint, b2: PlanPoint, a1: PlanPoint, a2: PlanPoint): Mat | null {
  const bx = b2.x - b1.x, by = b2.y - b1.y, ax = a2.x - a1.x, ay = a2.y - a1.y;
  const d = bx * bx + by * by;
  if (d < 1e-9) return null;
  // Liczba zespolona (a2 − a1) / (b2 − b1) = s·e^{iθ}.
  const c = (ax * bx + ay * by) / d, s = (ay * bx - ax * by) / d;
  return [c, s, -s, c, a1.x - (c * b1.x - s * b1.y), a1.y - (s * b1.x + c * b1.y)];
}

/** Odcinki `[x1, y1, x2, y2, …]` przekształcone macierzą. */
export function transformSegments(segs: Float32Array, m: Mat): Float32Array {
  const out = new Float32Array(segs.length);
  for (let i = 0; i < segs.length; i += 2) {
    const [x, y] = apply(m, segs[i], segs[i + 1]);
    out[i] = x;
    out[i + 1] = y;
  }
  return out;
}

export interface SegmentDiff {
  /** Odcinki tylko w bieżącej wersji (dodane). */
  added: Float32Array;
  /** Odcinki tylko w drugiej wersji (usunięte). */
  removed: Float32Array;
  same: number;
}

/** Klucz odcinka: końce zaokrąglone do siatki `grid` (px), kolejność końców bez znaczenia. */
function segKey(s: Float32Array, i: number, grid: number): string {
  const a = `${Math.round(s[i] / grid)},${Math.round(s[i + 1] / grid)}`, b = `${Math.round(s[i + 2] / grid)},${Math.round(s[i + 3] / grid)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function collect(keys: Map<string, number>, s: Float32Array, grid: number) {
  for (let i = 0; i < s.length; i += 4) {
    const k = segKey(s, i, grid);
    keys.set(k, (keys.get(k) ?? 0) + 1);
  }
}

function only(s: Float32Array, other: Map<string, number>, grid: number): Float32Array {
  const left = new Map(other);
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const k = segKey(s, i, grid);
    const n = left.get(k) ?? 0;
    if (n > 0) left.set(k, n - 1);
    else out.push(s[i], s[i + 1], s[i + 2], s[i + 3]);
  }
  return new Float32Array(out);
}

/**
 * Różnica rysunków: odcinki porównywane po zaokrąglonych końcach (wielozbiór — powtórzona linia liczy się osobno).
 * `current` i `other` w tym samym układzie (drugą wersję przekształca wołający).
 */
export function segmentDiff(current: Float32Array, other: Float32Array, grid = 2): SegmentDiff {
  const a = new Map<string, number>(), b = new Map<string, number>();
  collect(a, current, grid);
  collect(b, other, grid);
  const added = only(current, b, grid), removed = only(other, a, grid);
  return { added, removed, same: current.length / 4 - added.length / 4 };
}

/** Kolory różnicy pikseli (RGBA): dodane — zielony, usunięte — czerwony. */
const ADDED: [number, number, number] = [22, 163, 74];
const REMOVED: [number, number, number] = [220, 38, 38];

/**
 * Różnica pikseli dwóch wyrównanych obrazów tego samego rozmiaru (RGBA): ciemny piksel tylko w `current` — dodany
 * (zielony), tylko w `other` — usunięty (czerwony), reszta przezroczysta. „Ciemny” to jasność poniżej `threshold`.
 */
export function pixelDiff(current: Uint8ClampedArray, other: Uint8ClampedArray, threshold = 160): Uint8ClampedArray {
  const out = new Uint8ClampedArray(current.length);
  const dark = (p: Uint8ClampedArray, i: number) => p[i + 3] > 0 && 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2] < threshold;
  for (let i = 0; i < current.length; i += 4) {
    const a = dark(current, i), b = dark(other, i);
    if (a === b) continue;
    const c = a ? ADDED : REMOVED;
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return out;
}
