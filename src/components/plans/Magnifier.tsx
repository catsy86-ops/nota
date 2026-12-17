import { useLayoutEffect, useRef } from "react";
import type { PlanPoint } from "@/lib/plans/model";
import { PAPER } from "@/lib/paint/colors";
import { imageToScreen, type Viewport } from "@/lib/plans/viewport";

/** Bok lupy (px ekranu), powiększenie względem widoku i odstęp nad palcem — palec nie zasłania celu. */
const SIZE = 132;
const ZOOM = 3;
const LIFT = 96;

/**
 * Lupa 3× nad palcem (plan końcowy P4): wycinek podkładu wokół punktu celowania z krzyżykiem pośrodku. Rysuje z bitmapy
 * podkładu (kopia robocza albo oryginał) w skali `widok × 3`; przy krawędzi ekranu przesuwa się na bok.
 */
export function Magnifier({ base, imageW, view, at, size, invert }: {
  base: ImageBitmap;
  imageW: number;
  view: Viewport;
  at: PlanPoint;
  size: { w: number; h: number };
  invert: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const screen = imageToScreen(view, at);
  const left = Math.min(Math.max(screen.x - SIZE / 2, 4), Math.max(4, size.w - SIZE - 4));
  const top = screen.y - LIFT - SIZE >= 4 ? screen.y - LIFT - SIZE : Math.min(screen.y + LIFT, Math.max(4, size.h - SIZE - 4));

  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = c.height = Math.round(SIZE * dpr);
    const k = (view.scale * ZOOM * dpr);
    const r = base.width / imageW;
    const span = c.width / k;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = k / r < 2;
    ctx.drawImage(base, (at.x - span / 2) * r, (at.y - span / 2) * r, span * r, span * r, 0, 0, c.width, c.height);
    ctx.strokeStyle = getComputedStyle(c).getPropertyValue("--primary").trim() || "black";
    ctx.lineWidth = 1.5 * dpr;
    const m = c.width / 2;
    ctx.beginPath();
    ctx.moveTo(m - 12 * dpr, m); ctx.lineTo(m + 12 * dpr, m);
    ctx.moveTo(m, m - 12 * dpr); ctx.lineTo(m, m + 12 * dpr);
    ctx.stroke();
  }, [base, imageW, view.scale, at.x, at.y]);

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
