import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PAPER } from "@/lib/paint/colors";
import { centerFirst, levelFor, needsDetail, parentOf, TileCache, tileId, tilePixels, tilesFor, visibleRect, type Rect, type Tile } from "@/lib/plans/render/tiles";
import type { Viewport } from "@/lib/plans/viewport";
import type { DetailSource } from "./planBitmap";

/** Ok. 64 kafle po 1 MB (512 × 512 × 4) — limit z planu; więcej nie trzyma się na telefonie. */
const CACHE_TILES = 64;
const CACHE_BYTES = 64 * 1024 * 1024;
/** Ostre kafle dochodzą, gdy widok stoi tyle ms — w trakcie gestu rysujemy tylko to, co już jest w pamięci. */
const SETTLE_MS = 120;
const PARALLEL = 3;
/** Powyżej tylu pikseli urządzenia na piksel źródła rysujemy bez wygładzania (ostre piksele zamiast rozmycia). */
const PIXELATED_FROM = 2;

/** Co narysować w tej klatce: skala urządzenia, widoczna część obrazu i — gdy trzeba — kafle poziomu `z`. */
interface Frame { dpr: number; k: number; rect: Rect | null; tiles: Tile[] | null; z: number }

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
  const [cache] = useState(() => new TileCache<ImageBitmap>(CACHE_TILES, CACHE_BYTES, (b) => b.close()));
  const inflight = useRef(new Set<string>());
  /** Numer źródła: kafel, który dotrze po zmianie źródła (inna analiza, podkład), nie trafia do pamięci. */
  const source = useRef(0);
  const [arrived, setArrived] = useState(0);

  // Inne źródło kafli — stare kafle do kosza.
  useEffect(() => () => { source.current++; cache.clear(); inflight.current.clear(); }, [cache, detail, base]);

  const frame = useMemo((): Frame => {
    const dpr = window.devicePixelRatio || 1;
    const k = view.scale * dpr;
    const rect = visibleRect(view, size.w, size.h, width, height);
    const z = detail ? levelFor(k, detail.maxLevel) : 0;
    // DXF (P6): kafle przy każdym powiększeniu (także ujemne poziomy — kafel obejmuje wtedy więcej niż 512 px obrazu).
    const tiles = rect && detail && (detail.replacesBase || needsDetail(k, base.width / width, detail.maxLevel)) ? tilesFor(z, rect, width, height) : null;
    return { dpr, k, rect, tiles, z };
  }, [view, size.w, size.h, width, height, detail, base]);

  useLayoutEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { dpr, k, rect, tiles, z } = frame;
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
      if (tiles) {
        ctx.imageSmoothingEnabled = k / 2 ** z < PIXELATED_FROM;
        for (const t of tiles) {
          // `get` odświeża kafel w LRU — widoczne kafle wypadają z pamięci ostatnie.
          const own = cache.get(tileId(t));
          if (own) { ctx.drawImage(own, t.x, t.y, t.w, t.h); drawnTiles++; continue; }
          // Zastępstwo w trakcie gestu: kafel poziom niżej, jeśli jest ostrzejszy od podkładu.
          const p = parentOf(t);
          const pb = 2 ** p.z > rx ? cache.peek(tileId(p)) : undefined;
          if (pb) {
            const s = 2 ** p.z;
            ctx.drawImage(pb, (t.x - p.x) * s, (t.y - p.y) * s, t.w * s, t.h * s, t.x, t.y, t.w, t.h);
          }
        }
      }
    }
    // Stan rysowania do testów — wprost na elemencie, bez dodatkowego renderu.
    c.dataset.ready = "true";
    c.dataset.tiles = String(drawnTiles);
  }, [frame, base, width, height, view.tx, view.ty, size.w, size.h, cache, arrived]);

  // Po zatrzymaniu widoku: brakujące kafle, od środka, po kilka naraz. Nadejście kafli odświeża klatkę raz na ramkę animacji.
  // Ruch widoku przerywa trwające rendery (`signal`) — kafel z wektora potrafi trwać długo, a widok poszedł dalej.
  useEffect(() => {
    const { rect, tiles } = frame;
    if (!detail || !rect || !tiles) return;
    let live = true;
    const abort = new AbortController();
    let redraw = 0;
    const timer = setTimeout(() => {
      const queue = centerFirst(tiles.filter((t) => !cache.peek(tileId(t)) && !inflight.current.has(tileId(t))), rect);
      const next = async (): Promise<void> => {
        const t = queue.shift();
        if (!t || !live) return;
        const id = tileId(t);
        const from = source.current;
        inflight.current.add(id);
        const px = tilePixels(t);
        try {
          const bmp = await detail.tile(t, px, abort.signal);
          // Kafel z poprzedniego położenia też zostaje — wraca się do niego, a pobranie kosztowało dekodowanie.
          if (bmp && source.current === from) {
            cache.set(id, bmp, px.w * px.h * 4);
            redraw ||= requestAnimationFrame(() => { redraw = 0; setArrived((n) => n + 1); });
          } else bmp?.close();
        } catch { /* kafel się nie udał — zostaje podkład */ }
        inflight.current.delete(id);
        return next();
      };
      for (let i = 0; i < PARALLEL; i++) void next();
    }, SETTLE_MS);
    return () => { live = false; clearTimeout(timer); abort.abort(); };
  }, [detail, frame, cache]);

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
