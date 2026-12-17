/**
 * Przyciąganie (plan końcowy P4): do końców, środków i przecięć odcinków, do najbliższego punktu na odcinku, a bez
 * trafienia — do kierunku co 15° (w tym 45°) od poprzedniego punktu. Odcinki to trasy, znaczniki i — dla PDF — linie
 * rysunku (`pageSegments`). Promień podaje wołający w pikselach obrazu (z pikseli ekranu przez skalę widoku).
 *
 * Indeks: siatka kubełków. Odcinek trafia do każdego kubełka swojego prostokąta; bardzo długi (ponad 64 kubełki) — na
 * osobną listę sprawdzaną zawsze, żeby ramka arkusza nie zapychała siatki.
 */
export type SnapKind = "end" | "mid" | "intersection" | "nearest" | "angle";

export interface SnapResult {
  x: number;
  y: number;
  kind: SnapKind;
}

export interface SnapIndex {
  segs: Float32Array;
  cell: number;
  grid: Map<number, number[]>;
  long: number[];
}

const LONG_CELLS = 64;
/** Najwięcej odcinków sprawdzanych parami przy szukaniu przecięć (koszt kwadratowy). */
const PAIRS_MAX = 60;
const ANGLE_STEP = Math.PI / 12;
const RANK: Record<SnapKind, number> = { end: 0, mid: 1, intersection: 2, nearest: 3, angle: 4 };

const key = (cx: number, cy: number) => cx * 1_000_003 + cy;

/** `segs`: `[x1, y1, x2, y2, …]`. `cell` — bok kubełka w pikselach obrazu. */
export function buildSnapIndex(segs: Float32Array, cell = 64): SnapIndex {
  const grid = new Map<number, number[]>();
  const long: number[] = [];
  for (let i = 0; i < segs.length / 4; i++) {
    const x1 = segs[i * 4], y1 = segs[i * 4 + 1], x2 = segs[i * 4 + 2], y2 = segs[i * 4 + 3];
    const c0 = Math.floor(Math.min(x1, x2) / cell), c1 = Math.floor(Math.max(x1, x2) / cell);
    const r0 = Math.floor(Math.min(y1, y2) / cell), r1 = Math.floor(Math.max(y1, y2) / cell);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > LONG_CELLS) { long.push(i); continue; }
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        const k = key(c, r);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(i);
      }
    }
  }
  return { segs, cell, grid, long };
}

/** Odcinki trasy/znacznika `[x0, y0, x1, y1, …]` jako pary końców. */
export function polylineSegments(lines: readonly (readonly number[])[]): Float32Array {
  let n = 0;
  for (const pts of lines) n += Math.max(0, pts.length / 2 - 1);
  const out = new Float32Array(n * 4);
  let o = 0;
  for (const pts of lines) {
    for (let i = 2; i < pts.length; i += 2) {
      out[o++] = pts[i - 2]; out[o++] = pts[i - 1]; out[o++] = pts[i]; out[o++] = pts[i + 1];
    }
  }
  return out;
}

function nearestOnSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): [number, number] {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return [x1 + t * dx, y1 + t * dy];
}

/** Przecięcie dwóch odcinków (wnętrza i końce); `null` dla równoległych. */
export function intersect(a: readonly number[], b: readonly number[]): [number, number] | null {
  const [x1, y1, x2, y2] = a, [x3, y3, x4, y4] = b;
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
}

function candidates(index: SnapIndex, x: number, y: number, r: number): number[] {
  const { cell, grid } = index;
  const seen = new Set<number>(index.long);
  for (let c = Math.floor((x - r) / cell); c <= Math.floor((x + r) / cell); c++) {
    for (let rr = Math.floor((y - r) / cell); rr <= Math.floor((y + r) / cell); rr++) {
      for (const i of grid.get(key(c, rr)) ?? []) seen.add(i);
    }
  }
  return [...seen];
}

/**
 * Najlepszy punkt w promieniu `r` wokół `p`: najpierw rodzaj (koniec, środek, przecięcie, najbliższy), potem odległość.
 * Bez trafienia, z `anchor` — kierunek co 15° od niego, jeśli `p` leży w promieniu od tego promienia. Inaczej `null`.
 */
export function snapPoint(indexes: readonly SnapIndex[], p: { x: number; y: number }, r: number, anchor?: { x: number; y: number } | null): SnapResult | null {
  let best: SnapResult | null = null, bestD = Infinity;
  const consider = (x: number, y: number, kind: SnapKind) => {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d > r) return;
    if (!best || RANK[kind] < RANK[best.kind] || (RANK[kind] === RANK[best.kind] && d < bestD)) { best = { x, y, kind }; bestD = d; }
  };
  const near: number[][] = [];
  for (const index of indexes) {
    const { segs } = index;
    for (const i of candidates(index, p.x, p.y, r)) {
      const s = [segs[i * 4], segs[i * 4 + 1], segs[i * 4 + 2], segs[i * 4 + 3]];
      const [nx, ny] = nearestOnSegment(p.x, p.y, s[0], s[1], s[2], s[3]);
      if (Math.hypot(nx - p.x, ny - p.y) > r) continue;
      consider(s[0], s[1], "end");
      consider(s[2], s[3], "end");
      consider((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, "mid");
      consider(nx, ny, "nearest");
      if (near.length < PAIRS_MAX) near.push(s);
    }
  }
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const q = intersect(near[i], near[j]);
      if (q) consider(q[0], q[1], "intersection");
    }
  }
  if (best || !anchor) return best;
  const dx = p.x - anchor.x, dy = p.y - anchor.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const a = Math.round(Math.atan2(dy, dx) / ANGLE_STEP) * ANGLE_STEP;
  const ux = Math.cos(a), uy = Math.sin(a);
  const t = dx * ux + dy * uy;
  const x = anchor.x + ux * t, y = anchor.y + uy * t;
  return Math.hypot(x - p.x, y - p.y) <= r ? { x, y, kind: "angle" } : null;
}
