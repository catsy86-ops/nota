import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PlanPoint } from "@/lib/plans/model";
import { PAPER } from "@/lib/paint/colors";
import { detailTiles, lensRect, tileId } from "@/lib/plans/render/tiles";
import { imageToScreen, type Viewport } from "@/lib/plans/viewport";
import type { DetailSource } from "./planBitmap";
import { drawTiles, PIXELATED_FROM, useDetailTiles } from "./useDetailTiles";

/** Bok lupy (px ekranu), powiększenie względem widoku i odstęp nad palcem — palec nie zasłania celu. */
const SIZE = 132;
const ZOOM = 3;
const LIFT = 96;
/** Bok lupy jest mniejszy od kafla, więc widać najwyżej 2 × 2 kafle; reszta to zapas na ruch palca. */
const LENS_LIMITS = { count: 12, bytes: 12 * 1024 * 1024 };

/**
 * Lupa 3× nad palcem (plan końcowy P4, Fala 0.1): wycinek planu wokół punktu celowania z krzyżykiem pośrodku. Pod spodem
 * podkład (kopia robocza albo oryginał) w skali `widok × 3`, nad nim ostre kafle z `detail` — PDF, DXF albo oryginał
 * rastra — z poziomu lupy, nie widoku. Kafle dochodzą, gdy palec stanie; przy krawędzi ekranu lupa przesuwa się na bok.
 */
export function Magnifier({ base, imageW, imageH, view, at, size, invert, detail }: {
  base: ImageBitmap;
  imageW: number;
  imageH: number;
  view: Viewport;
  at: PlanPoint;
  size: { w: number; h: number };
  invert: boolean;
  detail?: DetailSource;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const screen = imageToScreen(view, at);
  const left = Math.min(Math.max(screen.x - SIZE / 2, 4), Math.max(4, size.w - SIZE - 4));
  const top = screen.y - LIFT - SIZE >= 4 ? screen.y - LIFT - SIZE : Math.min(screen.y + LIFT, Math.max(4, size.h - SIZE - 4));

  const dpr = window.devicePixelRatio || 1;
  const px = Math.round(SIZE * dpr);
  /** Piksele lupy na piksel obrazu. */
  const k = view.scale * ZOOM * dpr;
  const frame = useMemo(() => {
    const rect = lensRect(at, px / k, imageW, imageH);
    return { rect, tiles: detailTiles(detail, k, rect, base.width / imageW, imageW, imageH) };
  }, [at, px, k, imageW, imageH, detail, base]);
  // Palec przesunięty w obrębie tych samych kafli: pobieranie trwa dalej, zamiast zaczynać się od nowa.
  const key = frame.tiles?.map(tileId).join(" ") ?? "";
  const [want, setWant] = useState({ key, ...frame });
  if (want.key !== key) setWant({ key, ...frame });
  const { cache, arrived } = useDetailTiles(detail, base, want.rect, want.tiles, LENS_LIMITS);

  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = c.height = px;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, px, px);
    const { rect, tiles } = frame;
    let drawn = 0;
    if (rect) {
      // Układ obrazu: punkt celowania na środku lupy.
      ctx.setTransform(k, 0, 0, k, px / 2 - at.x * k, px / 2 - at.y * k);
      const rx = base.width / imageW, ry = base.height / imageH;
      ctx.imageSmoothingEnabled = k / rx < PIXELATED_FROM;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(base, rect.x * rx, rect.y * ry, rect.w * rx, rect.h * ry, rect.x, rect.y, rect.w, rect.h);
      if (tiles) drawn = drawTiles(ctx, tiles, cache, k, rx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.strokeStyle = getComputedStyle(c).getPropertyValue("--primary").trim() || "black";
    ctx.lineWidth = 1.5 * dpr;
    const m = px / 2;
    ctx.beginPath();
    ctx.moveTo(m - 12 * dpr, m); ctx.lineTo(m + 12 * dpr, m);
    ctx.moveTo(m, m - 12 * dpr); ctx.lineTo(m, m + 12 * dpr);
    ctx.stroke();
    // Stan do testów: ile ostrych kafli jest w lupie.
    c.dataset.tiles = String(drawn);
  }, [frame, base, imageW, imageH, at.x, at.y, k, px, dpr, cache, arrived]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="plan-magnifier"
      className="pointer-events-none absolute z-raised rounded-full border-2 border-primary shadow-elevation-2"
      style={{ left, top, width: SIZE, height: SIZE, filter: invert ? "invert(1) hue-rotate(180deg)" : undefined }}
    />
  );
}
