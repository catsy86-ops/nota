import type { MarkColor, MarkType, PlanMark, PlanPoint } from "./model";

/**
 * Znaczniki na planie (plan końcowy P5): pinezka, chmurka (prostokąt z łukami), strzałka i tekst. Kolor to nazwa tokenu
 * motywu — w nakładce `var(--…)`, w eksporcie wartość odczytana z CSS. Trafianie i kształty bez DOM.
 */
export const MARK_COLOR_VAR: Record<MarkColor, string> = {
  primary: "--primary",
  danger: "--destructive",
  warning: "--warning",
  success: "--success",
  info: "--accent",
};

export const MARK_COLOR_LABEL: Record<MarkColor, string> = { primary: "Akcent", danger: "Czerwony", warning: "Żółty", success: "Zielony", info: "Niebieski" };

/** Ile punktów stawia użytkownik dla rodzaju znacznika (chmurka — dwa narożniki, strzałka — początek i grot). */
export const MARK_POINTS: Record<Exclude<MarkType, "measure">, number> = { pin: 1, cloud: 2, arrow: 2, text: 1 };

/** Domyślny kolor: pinezka to zwykle usterka. */
export const defaultMarkColor = (type: MarkType): MarkColor => (type === "pin" ? "danger" : type === "cloud" ? "warning" : "primary");

function distToSegment(p: PlanPoint, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / l2));
  return Math.hypot(p.x - (x1 + t * dx), p.y - (y1 + t * dy));
}

/** Odległość punktu od znacznika (px obrazu); chmurka — od obrysu, z zerem w środku. */
export function markDistance(m: PlanMark, p: PlanPoint): number {
  const [x1, y1, x2 = x1, y2 = y1] = m.pts;
  if (m.type === "cloud") {
    const inside = p.x >= Math.min(x1, x2) && p.x <= Math.max(x1, x2) && p.y >= Math.min(y1, y2) && p.y <= Math.max(y1, y2);
    return inside ? 0 : Math.min(distToSegment(p, x1, y1, x2, y1), distToSegment(p, x2, y1, x2, y2), distToSegment(p, x2, y2, x1, y2), distToSegment(p, x1, y2, x1, y1));
  }
  if (m.type === "arrow" || m.type === "measure") {
    let best = Infinity;
    for (let i = 2; i < m.pts.length; i += 2) best = Math.min(best, distToSegment(p, m.pts[i - 2], m.pts[i - 1], m.pts[i], m.pts[i + 1]));
    return m.pts.length >= 4 ? best : Math.hypot(p.x - x1, p.y - y1);
  }
  return Math.hypot(p.x - x1, p.y - y1);
}

/** Najbliższy znacznik w promieniu `r` (px obrazu); wśród trafionych wygrywa najnowszy (rysowany na wierzchu). */
export function pickMark(marks: readonly PlanMark[], p: PlanPoint, r: number): string | null {
  let best: PlanMark | null = null, bestD = Infinity;
  for (const m of marks) {
    const d = markDistance(m, p);
    if (d <= r && (d < bestD || (d === bestD && best && m.at > best.at))) { best = m; bestD = d; }
  }
  return best?.id ?? null;
}

/**
 * Obrys chmurki (ścieżka SVG): prostokąt z łuków o promieniu ok. `bump` (px obrazu), wypukłych na zewnątrz — znak
 * „zmiana / uwaga” z rysunków budowlanych.
 */
export function cloudPath(x1: number, y1: number, x2: number, y2: number, bump: number): string {
  const l = Math.min(x1, x2), t = Math.min(y1, y2), r = Math.max(x1, x2), b = Math.max(y1, y2);
  const side = (len: number) => Math.max(1, Math.round(len / (bump * 2)));
  const parts: string[] = [`M${l} ${t}`];
  const edge = (fx: number, fy: number, tx: number, ty: number) => {
    const n = side(Math.hypot(tx - fx, ty - fy));
    for (let i = 1; i <= n; i++) {
      const x = fx + ((tx - fx) * i) / n, y = fy + ((ty - fy) * i) / n;
      const rr = Math.hypot(tx - fx, ty - fy) / n / 2;
      parts.push(`A${rr} ${rr} 0 0 1 ${x} ${y}`);
    }
  };
  edge(l, t, r, t);
  edge(r, t, r, b);
  edge(r, b, l, b);
  edge(l, b, l, t);
  return `${parts.join(" ")} Z`;
}
