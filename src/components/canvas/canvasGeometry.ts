import type { CanvasEdge, CanvasNode, CanvasSide } from "@/lib/canvas/model";

/** Krok kratki zeszytu — ta sama co w tle kartki (`paper-grid`, 20 px ≈ 5 mm). Karty przyciągają się do niej. */
export const GRID = 20;
export const snap = (v: number) => Math.round(v / GRID) * GRID;

export interface View { x: number; y: number; scale: number }
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2.5;
export const clampScale = (s: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s));

/** Powiększenie wokół punktu ekranu (kursor, środek dwóch palców) — punkt zostaje pod palcem. */
export function zoomAt(v: View, factor: number, sx: number, sy: number): View {
  const scale = clampScale(v.scale * factor);
  const k = scale / v.scale;
  return { scale, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k };
}

/** Widok, w którym mieszczą się wszystkie węzły (z marginesem), w oknie `w`×`h`. */
export function fitView(nodes: readonly CanvasNode[], w: number, h: number): View {
  if (!nodes.length) return { x: w / 2, y: h / 3, scale: 1 };
  const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width)), maxY = Math.max(...nodes.map((n) => n.y + n.height));
  const pad = 48;
  const scale = clampScale(Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxY - minY), 1));
  return { scale, x: (w - (maxX - minX) * scale) / 2 - minX * scale, y: (h - (maxY - minY) * scale) / 2 - minY * scale };
}

const center = (n: CanvasNode) => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 });

/** Strona karty, z której wychodzi krawędź: podana w pliku albo ta zwrócona do drugiej karty. */
function sideToward(a: CanvasNode, b: CanvasNode): CanvasSide {
  const ca = center(a), cb = center(b);
  const dx = cb.x - ca.x, dy = cb.y - ca.y;
  return Math.abs(dx) * a.height > Math.abs(dy) * a.width ? (dx > 0 ? "right" : "left") : (dy > 0 ? "bottom" : "top");
}

function anchor(n: CanvasNode, side: CanvasSide) {
  switch (side) {
    case "top": return { x: n.x + n.width / 2, y: n.y, nx: 0, ny: -1 };
    case "bottom": return { x: n.x + n.width / 2, y: n.y + n.height, nx: 0, ny: 1 };
    case "left": return { x: n.x, y: n.y + n.height / 2, nx: -1, ny: 0 };
    case "right": return { x: n.x + n.width, y: n.y + n.height / 2, nx: 1, ny: 0 };
  }
}

/** Ścieżka SVG krzywej Béziera między kartami i punkt na środku (na etykietę). */
export function edgePath(e: CanvasEdge, from: CanvasNode, to: CanvasNode): { d: string; mid: { x: number; y: number } } {
  const a = anchor(from, e.fromSide ?? sideToward(from, to));
  const b = anchor(to, e.toSide ?? sideToward(to, from));
  const len = Math.max(40, Math.min(160, Math.hypot(b.x - a.x, b.y - a.y) / 2));
  const c1 = { x: a.x + a.nx * len, y: a.y + a.ny * len };
  const c2 = { x: b.x + b.nx * len, y: b.y + b.ny * len };
  const mid = { x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 };
  return { d: `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`, mid };
}

/** Kolory JSON Canvas 1–6 → paleta notatek aplikacji (`data-note-color`), więc pasują do każdego stylu i schematu. */
export const CANVAS_COLOR_TO_NOTE: Record<string, string> = { "1": "rose", "2": "peach", "3": "sand", "4": "mint", "5": "sky", "6": "lavender" };
export const CANVAS_COLOR_LABEL: Record<string, string> = { "1": "czerwony", "2": "pomarańczowy", "3": "żółty", "4": "zielony", "5": "niebieski", "6": "fioletowy" };
export const noteColorOf = (c: string | undefined) => (c && CANVAS_COLOR_TO_NOTE[c]) || undefined;
