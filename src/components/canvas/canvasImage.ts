import type { CanvasData, CanvasNode } from "@/lib/canvas/model";
import { edgePath } from "./canvasGeometry";

/**
 * Obraz PNG kanwy (K3 planu rozwoju): karty, grupy i strzałki na kratce, w jasnej palecie — do wysłania albo
 * wydruku niezależnie od stylu aplikacji (jak „Obraz miesiąca” w Grafiku). Kolory JSON Canvas: presety „1”–„6”
 * albo `#rrggbb` z pliku.
 */

const PAD = 40;
/** Najdłuższy bok obrazu w pikselach — duża kanwa dostaje mniejszą skalę, żeby plik nie urósł ponad miarę. */
export const CANVAS_IMAGE_MAX_SIDE = 6000;

const PRESET: Record<string, string> = { "1": "#d9534f", "2": "#e8892c", "3": "#d4a72c", "4": "#3f9a52", "5": "#3b82c4", "6": "#8a5cc4" };
const PAPER = "#fbfaf6", GRID_LINE = "#ece8dc", INK = "#1f2328", MUTED = "#6b6f76", BORDER = "#d6d2c6", CARD = "#ffffff";

export function colorOf(c: string | undefined): string | null {
  if (!c) return null;
  if (PRESET[c]) return PRESET[c];
  return /^#[0-9a-f]{6}$/i.test(c) ? c : null;
}

/** Obszar kart z marginesem; pusta kanwa — `null`. */
export function canvasBounds(nodes: readonly CanvasNode[]): { x: number; y: number; w: number; h: number } | null {
  if (nodes.length === 0) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x + n.width); y1 = Math.max(y1, n.y + n.height);
  }
  return { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + PAD * 2, h: y1 - y0 + PAD * 2 };
}

/** Skala obrazu: domyślnie 2× (ostro na telefonie), mniejsza, gdy dłuższy bok przekroczyłby limit. */
export function imageScale(b: { w: number; h: number }, preferred = 2): number {
  return Math.min(preferred, CANVAS_IMAGE_MAX_SIDE / Math.max(b.w, b.h));
}

/** Zawijanie tekstu po słowach do szerokości; najwyżej `maxLines`, ostatnia z wielokropkiem. */
export function wrapText(text: string, width: number, measure: (s: string) => number, maxLines: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width || !line) line = next;
      else { out.push(line); line = word; }
      if (out.length >= maxLines) break;
    }
    if (out.length >= maxLines) break;
    out.push(line);
  }
  if (out.length > maxLines) out.length = maxLines;
  const joined = text.replace(/\s+/g, " ").trim();
  if (out.length === maxLines && out.join(" ").length < joined.length) out[maxLines - 1] = `${out[maxLines - 1].replace(/\s*\S*$/, "")}…`;
  return out;
}

/** Rysuje kanwę. `textOf` daje tytuł i treść karty (notatka prywatna — sam napis „Notatka prywatna”). */
export function drawCanvasImage(data: CanvasData, textOf: (n: CanvasNode) => { title?: string; body: string }): HTMLCanvasElement | null {
  const b = canvasBounds(data.nodes);
  if (!b) return null;
  const scale = imageScale(b);
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(b.w * scale);
  cv.height = Math.ceil(b.h * scale);
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.translate(-b.x, -b.y);

  ctx.fillStyle = PAPER;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = GRID_LINE;
  ctx.lineWidth = 1;
  for (let x = Math.ceil(b.x / 20) * 20; x < b.x + b.w; x += 20) { ctx.beginPath(); ctx.moveTo(x, b.y); ctx.lineTo(x, b.y + b.h); ctx.stroke(); }
  for (let y = Math.ceil(b.y / 20) * 20; y < b.y + b.h; y += 20) { ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke(); }

  const font = (size: number, weight = 400) => `${weight} ${size}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const groups = data.nodes.filter((n) => n.type === "group");
  const cards = data.nodes.filter((n) => n.type !== "group");
  for (const g of groups) {
    const c = colorOf(g.color) ?? MUTED;
    ctx.save();
    ctx.fillStyle = `${c}10`;
    ctx.strokeStyle = c;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.roundRect(g.x, g.y, g.width, g.height, 8); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = c;
    ctx.font = font(12, 600);
    ctx.fillText(textOf(g).body || "grupa", g.x + 10, g.y + 18);
  }

  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  for (const e of data.edges) {
    const from = byId.get(e.fromNode), to = byId.get(e.toNode);
    if (!from || !to) continue;
    const { d, mid } = edgePath(e, from, to);
    const c = colorOf(e.color) ?? MUTED;
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    ctx.lineWidth = 2;
    ctx.stroke(new Path2D(d));
    // Grot: kierunek z ostatniego odcinka ścieżki (C … x2 y2 x y).
    const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    if ((e.toEnd ?? "arrow") === "arrow" && nums.length >= 4) {
      const [px, py, x, y] = nums.slice(-4);
      const ang = Math.atan2(y - py, x - px);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 10 * Math.cos(ang - 0.45), y - 10 * Math.sin(ang - 0.45));
      ctx.lineTo(x - 10 * Math.cos(ang + 0.45), y - 10 * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }
    if (e.label) { ctx.fillStyle = INK; ctx.font = font(11); ctx.textAlign = "center"; ctx.fillText(e.label, mid.x, mid.y - 6); ctx.textAlign = "left"; }
  }

  for (const n of cards) {
    const c = colorOf(n.color);
    ctx.fillStyle = CARD;
    ctx.strokeStyle = c ?? BORDER;
    ctx.lineWidth = c ? 2 : 1;
    ctx.beginPath(); ctx.roundRect(n.x, n.y, n.width, n.height, 8); ctx.fill(); ctx.stroke();
    if (c) { ctx.fillStyle = c; ctx.fillRect(n.x + 10, n.y, 24, 4); }
    const { title, body } = textOf(n);
    let y = n.y + 12;
    const inner = n.width - 20;
    ctx.save();
    ctx.beginPath(); ctx.rect(n.x, n.y, n.width, n.height); ctx.clip();
    if (title) {
      ctx.fillStyle = INK; ctx.font = font(14, 600);
      for (const l of wrapText(title, inner, (s) => ctx.measureText(s).width, 2)) { y += 16; ctx.fillText(l, n.x + 10, y); }
      y += 4;
    }
    ctx.fillStyle = title ? MUTED : INK; ctx.font = font(13);
    const room = Math.max(1, Math.floor((n.y + n.height - 10 - y) / 17));
    for (const l of wrapText(body, inner, (s) => ctx.measureText(s).width, room)) { y += 17; ctx.fillText(l, n.x + 10, y); }
    ctx.restore();
  }
  return cv;
}

/** PNG synchronicznie (data URL), jak w Grafiku — pobranie rusza w tym samym kliknięciu. */
export function canvasPngBlob(cv: HTMLCanvasElement): Blob {
  const bytes = Uint8Array.from(atob(cv.toDataURL("image/png").split(",")[1]), (ch) => ch.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}
