import { PLAN_ROUTE_POINTS_MAX } from "./model";

/**
 * „Trasy z warstwy” (plan końcowy P8): odcinki jednej warstwy rysunku (piksele obrazu) łączone w polilinie po stykających
 * się końcach (tolerancja `tol`), z usunięciem punktów pośrednich na prostej i podziałem na trasy po
 * `PLAN_ROUTE_POINTS_MAX` punktów. Krótsze niż `minLength` (litery, kreski wymiarowe) są pomijane.
 */
const key = (x: number, y: number, tol: number) => `${Math.round(x / tol)},${Math.round(y / tol)}`;

export function chainSegments(segs: Float32Array, tol = 1, minLength = 0): number[][] {
  const n = segs.length / 4;
  const used = new Uint8Array(n);
  const ends = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    for (const [x, y] of [[segs[i * 4], segs[i * 4 + 1]], [segs[i * 4 + 2], segs[i * 4 + 3]]]) {
      const k = key(x, y, tol);
      const list = ends.get(k);
      if (list) list.push(i); else ends.set(k, [i]);
    }
  }
  /** Następny nieużyty odcinek stykający się z punktem (x, y) i jego drugi koniec. */
  const nextFrom = (x: number, y: number): [number, number] | null => {
    for (const j of ends.get(key(x, y, tol)) ?? []) {
      if (used[j]) continue;
      used[j] = 1;
      const [ax, ay, bx, by] = [segs[j * 4], segs[j * 4 + 1], segs[j * 4 + 2], segs[j * 4 + 3]];
      return key(ax, ay, tol) === key(x, y, tol) ? [bx, by] : [ax, ay];
    }
    return null;
  };
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const fwd: number[] = [segs[i * 4], segs[i * 4 + 1], segs[i * 4 + 2], segs[i * 4 + 3]];
    for (let p = nextFrom(fwd[2], fwd[3]); p; p = nextFrom(p[0], p[1])) fwd.push(p[0], p[1]);
    const back: number[] = [];
    for (let p = nextFrom(fwd[0], fwd[1]); p; p = nextFrom(p[0], p[1])) back.unshift(p[0], p[1]);
    const pts = simplify([...back, ...fwd]);
    if (length(pts) >= minLength) out.push(...split(pts));
  }
  return out;
}

const length = (pts: readonly number[]) => {
  let s = 0;
  for (let i = 2; i < pts.length; i += 2) s += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return s;
};

/** Usuwa punkty leżące na prostej między sąsiadami (łuki zostają — ich punkty nie są współliniowe). */
function simplify(pts: number[]): number[] {
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length - 2; i += 2) {
    const ax = out[out.length - 2], ay = out[out.length - 1], bx = pts[i], by = pts[i + 1], cx = pts[i + 2], cy = pts[i + 3];
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(cross) > 1e-3 * Math.hypot(cx - ax, cy - ay)) out.push(bx, by);
  }
  out.push(pts[pts.length - 2], pts[pts.length - 1]);
  return out.map((v) => Math.round(v * 10) / 10);
}

/** Podział na trasy po najwyżej `PLAN_ROUTE_POINTS_MAX` punktów (wspólny punkt na styku). */
function split(pts: number[]): number[][] {
  const max = PLAN_ROUTE_POINTS_MAX * 2;
  if (pts.length <= max) return [pts];
  const out: number[][] = [];
  for (let i = 0; i < pts.length - 2; i += max - 2) out.push(pts.slice(i, i + max));
  return out;
}

/** Wstawienia bloków zgrupowane po nazwie (liczniki do mapowania na symbole). */
export function blockCounts(inserts: readonly { name: string }[]): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const i of inserts) m.set(i.name, (m.get(i.name) ?? 0) + 1);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
