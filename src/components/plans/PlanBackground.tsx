import { useLayoutEffect, useMemo, useRef } from "react";
import { PAPER } from "@/lib/paint/colors";
import { detailTiles, visibleRect, type Rect, type Tile } from "@/lib/plans/render/tiles";
import type { Viewport } from "@/lib/plans/viewport";
import type { DetailSource } from "./planBitmap";
import { drawTiles, PIXELATED_FROM, useDetailTiles } from "./useDetailTiles";

/** Ok. 64 kafle po 1 MB (512 × 512 × 4) — limit z planu; więcej nie trzyma się na telefonie. */
const CACHE_LIMITS = { count: 64, bytes: 64 * 1024 * 1024 };

/** Co narysować w tej klatce: skala urządzenia, widoczna część obrazu i — gdy trzeba — kafle z `detail`. */
interface Frame { dpr: number; k: number; rect: Rect | null; tiles: Tile[] | null }

/**
 * Podkład planu na `<canvas>` (plan końcowy P2) zamiast SVG `<image>`. Każda klatka przesuwania to kilka `drawImage`:
 * podkład (kopia robocza albo oryginał) przycięty do widocznej części, a nad nim — gdy powiększenie przekracza
 * rozdzielczość podkładu — ostre kafle 512 px z `detail`. Brakujący kafel zastępuje kafel poziom niżej (jeśli jest),
 * a pod spodem zawsze leży podkład, więc nigdy nie widać dziury.
 */
export function PlanBackground({ base, width, height, view, size, invert, detail }: {
  base: ImageBitmap;
  /** Wymiary oryginału — układ współrzędnych planu. */
  width: number;
  height: number;
  view: Viewport;
  size: { w: number; h: number };
  /** Ciemny / jasny papier: odwrócona jasność z zachowanym odcieniem (kolory instalacji zostają rozpoznawalne). */
  invert: boolean;
  detail?: DetailSource;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  const frame = useMemo((): Frame => {
    const dpr = window.devicePixelRatio || 1;
    const k = view.scale * dpr;
    const rect = visibleRect(view, size.w, size.h, width, height);
    // DXF (P6): kafle przy każdym powiększeniu (także ujemne poziomy — kafel obejmuje wtedy więcej niż 512 px obrazu).
    const tiles = detailTiles(detail, k, rect, base.width / width, width, height);
    return { dpr, k, rect, tiles };
  }, [view, size.w, size.h, width, height, detail, base]);
  // Po zatrzymaniu widoku: brakujące kafle, od środka, po kilka naraz (`useDetailTiles`).
  const { cache, arrived } = useDetailTiles(detail, base, frame.rect, frame.tiles, CACHE_LIMITS);

  useLayoutEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { dpr, k, rect, tiles } = frame;
    const W = Math.max(1, Math.round(size.w * dpr)), H = Math.max(1, Math.round(size.h * dpr));
    if (c.width !== W) c.width = W;
    if (c.height !== H) c.height = H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    let drawnTiles = 0;
    if (rect) {
      ctx.setTransform(k, 0, 0, k, view.tx * dpr, view.ty * dpr);
      // Kartka pod planem: przezroczysty PNG ma tło jak papier.
      ctx.fillStyle = PAPER;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      const rx = base.width / width, ry = base.height / height;
      ctx.imageSmoothingEnabled = k / rx < PIXELATED_FROM;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(base, rect.x * rx, rect.y * ry, rect.w * rx, rect.h * ry, rect.x, rect.y, rect.w, rect.h);
      if (tiles) drawnTiles = drawTiles(ctx, tiles, cache, k, rx);
    }
    // Stan rysowania do testów — wprost na elemencie, bez dodatkowego renderu.
    c.dataset.ready = "true";
    c.dataset.tiles = String(drawnTiles);
  }, [frame, base, width, height, view.tx, view.ty, size.w, size.h, cache, arrived]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-testid="plan-background"
      className="absolute inset-0 h-full w-full"
      style={invert ? { filter: "invert(1) hue-rotate(180deg)" } : undefined}
    />
  );
}
