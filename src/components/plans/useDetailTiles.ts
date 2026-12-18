import { useEffect, useMemo, useRef, useState } from "react";
import { centerFirst, parentOf, TileCache, tileId, tilePixels, type Rect, type Tile } from "@/lib/plans/render/tiles";
import type { DetailSource } from "./planBitmap";

/** Ostre kafle dochodzą, gdy widok (albo palec lupy) stoi tyle ms — w trakcie gestu rysujemy tylko to, co już jest w pamięci. */
const SETTLE_MS = 120;
const PARALLEL = 3;
/** Powyżej tylu pikseli urządzenia na piksel źródła rysujemy bez wygładzania (ostre piksele zamiast rozmycia). */
const PIXELATED_FROM = 2;

/**
 * Pamięć ostrych kafli z `detail` (podkład planu, lupa): LRU z limitem liczby i bajtów, dociąganie brakujących `tiles`
 * po zatrzymaniu, od środka `rect`, po kilka naraz. Nadejście kafli zwiększa `arrived` raz na ramkę animacji — sygnał do
 * przerysowania. Zmiana listy kafli przerywa trwające rendery (`signal`) — kafel z wektora potrafi trwać długo, a widok
 * poszedł dalej; ta sama lista (drobny ruch widoku, palec lupy w obrębie tych samych kafli) nie przerywa niczego.
 * Inne źródło albo podkład czyści pamięć; kafel, który dotrze po zmianie, do niej nie trafia.
 */
export function useDetailTiles(detail: DetailSource | undefined, base: ImageBitmap, rect: Rect | null, tiles: Tile[] | null, limits: { count: number; bytes: number }) {
  const [cache] = useState(() => new TileCache<ImageBitmap>(limits.count, limits.bytes, (b) => b.close()));
  const inflight = useRef(new Set<string>());
  /** Numer źródła: kafel, który dotrze po zmianie źródła (inna analiza, podkład), nie trafia do pamięci. */
  const source = useRef(0);
  const [arrived, setArrived] = useState(0);
  const key = tiles?.map(tileId).join(" ") ?? "";
  // Zależność to lista kafli (klucz), nie tożsamość tablicy — `rect` służy tylko do kolejności od środka.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const want = useMemo(() => (rect && tiles ? { rect, tiles } : null), [key]);

  // Inne źródło kafli — stare kafle do kosza.
  useEffect(() => () => { source.current++; cache.clear(); inflight.current.clear(); }, [cache, detail, base]);

  useEffect(() => {
    if (!detail || !want) return;
    let live = true;
    const abort = new AbortController();
    let redraw = 0;
    const timer = setTimeout(() => {
      const queue = centerFirst(want.tiles.filter((t) => !cache.peek(tileId(t)) && !inflight.current.has(tileId(t))), want.rect);
      const next = async (): Promise<void> => {
        const t = queue.shift();
        if (!t || !live) return;
        const id = tileId(t);
        const from = source.current;
        inflight.current.add(id);
        const px = tilePixels(t);
        try {
          const bmp = await detail.render(t, 2 ** t.z, px, abort.signal);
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
  }, [detail, want, cache]);

  return { cache, arrived };
}

/**
 * Rysuje kafle z pamięci w układzie obrazu (transformacja `ctx` już ustawiona, `k` — piksele urządzenia na piksel obrazu).
 * Brakujący kafel zastępuje kafel poziom niżej, jeśli jest ostrzejszy od podkładu (`baseRes`). Zwraca liczbę własnych kafli.
 */
function drawTiles(ctx: CanvasRenderingContext2D, tiles: readonly Tile[], cache: TileCache<ImageBitmap>, k: number, baseRes: number): number {
  let drawn = 0;
  for (const t of tiles) {
    ctx.imageSmoothingEnabled = k / 2 ** t.z < PIXELATED_FROM;
    // `get` odświeża kafel w LRU — widoczne kafle wypadają z pamięci ostatnie.
    const own = cache.get(tileId(t));
    if (own) { ctx.drawImage(own, t.x, t.y, t.w, t.h); drawn++; continue; }
    // Zastępstwo w trakcie gestu: kafel poziom niżej, jeśli jest ostrzejszy od podkładu.
    const p = parentOf(t);
    const pb = 2 ** p.z > baseRes ? cache.peek(tileId(p)) : undefined;
    if (pb) {
      const s = 2 ** p.z;
      ctx.drawImage(pb, (t.x - p.x) * s, (t.y - p.y) * s, t.w * s, t.h * s, t.x, t.y, t.w, t.h);
    }
  }
  return drawn;
}

/**
 * Klatka planu w układzie obrazu (transformacja `ctx` już ustawiona): podkład przycięty do `rect`, nad nim kafle z pamięci.
 * Wspólne dla podkładu edytora i lupy. Zwraca liczbę narysowanych własnych kafli.
 */
export function drawPlan(ctx: CanvasRenderingContext2D, base: ImageBitmap, imageW: number, imageH: number, rect: Rect, k: number, tiles: readonly Tile[] | null, cache: TileCache<ImageBitmap>): number {
  const rx = base.width / imageW, ry = base.height / imageH;
  ctx.imageSmoothingEnabled = k / rx < PIXELATED_FROM;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(base, rect.x * rx, rect.y * ry, rect.w * rx, rect.h * ry, rect.x, rect.y, rect.w, rect.h);
  return tiles ? drawTiles(ctx, tiles, cache, k, rx) : 0;
}
