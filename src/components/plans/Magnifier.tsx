import { useLayoutEffect, useMemo, useRef } from "react";
import type { PlanPoint } from "@/lib/plans/model";
import { PAPER } from "@/lib/paint/colors";
import { detailTiles, lensRect } from "@/lib/plans/render/tiles";
import { imageToScreen, type Viewport } from "@/lib/plans/viewport";
import type { DetailSource } from "./planBitmap";
import { drawPlan, useDetailTiles } from "./useDetailTiles";

/** Bok lupy (px ekranu), powiększenie względem widoku i odstęp nad palcem — palec nie zasłania celu. */
const SIZE = 132;
const ZOOM = 3;
const LIFT = 96;
/** Widać najwyżej 2 × 2 kafle, a na gęstym ekranie (lupa do 396 px, kafel od 256 px) 3 × 3; reszta to zapas na ruch palca. */
const LENS_LIMITS = { count: 12, bytes: 12 * 1024 * 1024 };

/**
 * Lupa 3× nad palcem (plan końcowy P4, Fala 0.1): wycinek planu wokół punktu celowania z krzyżykiem pośrodku. Pod spodem
 * podkład (kopia robocza albo oryginał) w skali `widok × 3`, nad nim ostre kafle z `detail` — PDF, DXF albo oryginał
 * rastra — z poziomu lupy, nie widoku. Kafle dochodzą, gdy palec stanie; przy krawędzi ekranu lupa przesuwa się na bok.
 * Zamontowana przez cały tryb Pomiaru (`lens`/`at` puste między celowaniami) — pamięć kafli przeżywa kolejne stuknięcia.
 */
export function Magnifier({ base, imageW, imageH, lens, at, invert, detail }: {
  base: ImageBitmap;
  imageW: number;
  imageH: number;
  /** Widok i rozmiar okna z chwili naciśnięcia; `null` — nikt nie celuje. */
  lens: { view: Viewport; size: { w: number; h: number } } | null;
  at: PlanPoint | null;
  invert: boolean;
  detail?: DetailSource;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  /** Kolor krzyżyka z motywu — odczyt stylu raz na lupę, nie przy każdym ruchu palca. */
  const ink = useRef<string | null>(null);
  const dpr = window.devicePixelRatio || 1;
  const px = Math.round(SIZE * dpr);
  /** Piksele lupy na piksel obrazu. */
  const k = (lens?.view.scale ?? 1) * ZOOM * dpr;
  const frame = useMemo(() => {
    const rect = at && lens ? lensRect(at, px / k, imageW, imageH) : null;
    return { rect, tiles: detailTiles(detail, k, rect, base.width / imageW, imageW, imageH) };
  }, [at, lens, px, k, imageW, imageH, detail, base]);
  const { cache, arrived } = useDetailTiles(detail, base, frame.rect, frame.tiles, LENS_LIMITS);

  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !at) return;
    if (c.width !== px) c.width = c.height = px;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, px, px);
    const { rect, tiles } = frame;
    let drawn = 0;
    if (rect) {
      // Układ obrazu: punkt celowania na środku lupy.
      ctx.setTransform(k, 0, 0, k, px / 2 - at.x * k, px / 2 - at.y * k);
      drawn = drawPlan(ctx, base, imageW, imageH, rect, k, tiles, cache);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.strokeStyle = (ink.current ??= getComputedStyle(c).getPropertyValue("--primary").trim() || "black");
    ctx.lineWidth = 1.5 * dpr;
    const m = px / 2;
    ctx.beginPath();
    ctx.moveTo(m - 12 * dpr, m); ctx.lineTo(m + 12 * dpr, m);
    ctx.moveTo(m, m - 12 * dpr); ctx.lineTo(m, m + 12 * dpr);
    ctx.stroke();
    // Stan do testów: ile ostrych kafli jest w lupie.
    c.dataset.tiles = String(drawn);
  }, [frame, base, imageW, imageH, at, k, px, dpr, cache, arrived]);

  if (!lens || !at) return null;
  const screen = imageToScreen(lens.view, at);
  const { size } = lens;
  const left = Math.min(Math.max(screen.x - SIZE / 2, 4), Math.max(4, size.w - SIZE - 4));
  const top = screen.y - LIFT - SIZE >= 4 ? screen.y - LIFT - SIZE : Math.min(screen.y + LIFT, Math.max(4, size.h - SIZE - 4));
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
