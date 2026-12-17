import type { MeasureShape } from "./model";

/**
 * Pomiary na planie (plan końcowy P4): długość odcinka, suma po ścieżce, pole z obwodem (wzór Gaussa) i kąt. Wszystko
 * w pikselach oryginału; metry przez `metersPerPixel` (pole — przez jego kwadrat). Punkty jak w trasach: `[x0, y0, …]`.
 */
export interface MeasureResult {
  /** Długość ścieżki albo obwód wielokąta (px). */
  length: number;
  /** Pole wielokąta (px²) — tylko `area`. */
  area?: number;
  /** Kąt w stopniach (0–180) w środkowym punkcie — tylko `angle`. */
  angle?: number;
}

/** Suma długości kolejnych odcinków; `closed` dolicza powrót do początku. */
export function pathLength(pts: readonly number[], closed = false): number {
  let sum = 0;
  const n = pts.length / 2;
  for (let i = 1; i < n; i++) sum += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  if (closed && n > 2) sum += Math.hypot(pts[0] - pts[(n - 1) * 2], pts[1] - pts[(n - 1) * 2 + 1]);
  return sum;
}

/** Pole wielokąta wzorem Gaussa (wartość bezwzględna — kierunek obiegu bez znaczenia). */
export function polygonArea(pts: readonly number[]): number {
  const n = pts.length / 2;
  if (n < 3) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
  }
  return Math.abs(s) / 2;
}

/** Kąt ABC w stopniach (0–180); `null`, gdy ramię ma zerową długość. */
export function angleAt(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number | null {
  const ux = ax - bx, uy = ay - by, vx = cx - bx, vy = cy - by;
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
  if (lu === 0 || lv === 0) return null;
  const raw = (ux * vx + uy * vy) / (lu * lv);
  // Bardzo krótkie ramiona: iloczyn długości schodzi do zera i dzielenie daje NaN.
  if (!Number.isFinite(raw)) return null;
  const cos = Math.min(1, Math.max(-1, raw));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function measure(shape: MeasureShape, pts: readonly number[]): MeasureResult {
  if (shape === "area") return { length: pathLength(pts, true), area: polygonArea(pts) };
  if (shape === "angle") {
    if (pts.length < 6) return { length: pathLength(pts) };
    const angle = angleAt(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5]);
    return { length: pathLength(pts), ...(angle !== null ? { angle } : {}) };
  }
  return { length: pathLength(pts) };
}

const nf = (digits: number) => new Intl.NumberFormat("pl-PL", { maximumFractionDigits: digits, minimumFractionDigits: digits });

/** Opis wyniku do panelu i znacznika: metry (m, m²) ze skalą, inaczej piksele z dopiskiem „bez skali”. */
export function formatMeasure(shape: MeasureShape, r: MeasureResult, mpp: number | null): string {
  if (shape === "angle") return r.angle === undefined ? "—" : `${nf(1).format(r.angle)}°`;
  const len = mpp === null ? `${nf(0).format(r.length)} px (bez skali)` : `${nf(2).format(r.length * mpp)} m`;
  if (shape !== "area") return len;
  const area = mpp === null ? `${nf(0).format(r.area ?? 0)} px² (bez skali)` : `${nf(2).format((r.area ?? 0) * mpp * mpp)} m²`;
  return `${area} · obwód ${len}`;
}
