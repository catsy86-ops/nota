import { inkOnPaper, rgbCss } from "./aci";
import type { DxfResult } from "./parse";

/**
 * Rysowanie DXF na płótnie (plan końcowy P6) — wspólne dla rastra analizy i ostrych kafli. Piksel płótna:
 * `x = sx·k − ox`, `y = (H − sy)·k − oy`, gdzie `sx`, `sy` to współrzędne z `segs` (świat minus róg zasięgu),
 * `H` — wysokość zasięgu (oś Y w dół jak w obrazie). Warstwy z `hidden` pomijane; kolor warstwy na białym papierze.
 */
export interface DxfView {
  k: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
}

/** Tekst mniejszy niż tyle pikseli nie jest rysowany (i tak nieczytelny, a kosztuje). */
const TEXT_MIN_PX = 3;

export function drawDxf(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, r: DxfResult, hidden: ReadonlySet<number>, v: DxfView, lineWidth = 1): void {
  const H = r.maxY - r.minY;
  const { k, ox, oy, w, h } = v;
  // Prostokąt widoku w jednostkach `segs` — odcinki całkiem poza nim pomijamy.
  const x0 = ox / k, x1 = (ox + w) / k, y1 = H - oy / k, y0 = H - (oy + h) / k;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  for (let l = 0; l < r.layers.length; l++) {
    if (hidden.has(l)) continue;
    const s = r.segs[l];
    if (!s.length) continue;
    ctx.strokeStyle = rgbCss(inkOnPaper(r.layers[l].color));
    ctx.beginPath();
    for (let i = 0; i < s.length; i += 4) {
      const a = s[i], b = s[i + 1], c = s[i + 2], d = s[i + 3];
      if ((a < x0 && c < x0) || (a > x1 && c > x1) || (b < y0 && d < y0) || (b > y1 && d > y1)) continue;
      ctx.moveTo(a * k - ox, (H - b) * k - oy);
      ctx.lineTo(c * k - ox, (H - d) * k - oy);
    }
    ctx.stroke();
  }
  for (const t of r.texts) {
    if (hidden.has(t.layer)) continue;
    const size = t.h * k;
    if (size < TEXT_MIN_PX) continue;
    const px = (t.x - r.minX) * k - ox, py = (r.maxY - t.y) * k - oy;
    if (px < -size * t.str.length || px > w + size * t.str.length || py < -size * 4 || py > h + size * 4) continue;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((-t.rot * Math.PI) / 180);
    ctx.font = `${size}px ui-monospace, monospace`;
    ctx.fillStyle = rgbCss(inkOnPaper(r.layers[t.layer]?.color ?? 0));
    ctx.fillText(t.str, 0, 0);
    ctx.restore();
  }
}

/** Warstwy ukryte domyślnie (wyłączone albo zamrożone w pliku) albo z listy nazw analizy (`l␁pid`). */
export function hiddenLayers(r: DxfResult, names: readonly string[] | null): Set<number> {
  const set = new Set<number>();
  const byName = names ? new Set(names) : null;
  r.layers.forEach((l, i) => { if (byName ? byName.has(l.name) : l.off) set.add(i); });
  return set;
}
