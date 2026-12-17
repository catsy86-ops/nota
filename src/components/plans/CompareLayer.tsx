import { useLayoutEffect, useRef } from "react";
import { PAPER } from "@/lib/paint/colors";
import type { Mat } from "@/lib/plans/compare";
import type { Viewport } from "@/lib/plans/viewport";

export type CompareMode = "curtain" | "overlay" | "diff";

/**
 * Druga wersja planu nad podkładem (plan końcowy P7): „Kurtyna” — po lewej od suwaka druga wersja, po prawej bieżąca;
 * „Nakładka” — druga wersja półprzezroczysta (mieszanie „multiply”: linie obu wersji widać naraz); „Różnica” rastrowa —
 * gotowa bitmapa różnicy w układzie bieżącego obrazu (różnicę wektorową rysuje nakładka SVG). `m` przenosi piksele
 * obrazu drugiej wersji na piksele bieżącej.
 */
export function CompareLayer({ mode, other, otherImageW, m, diff, imageW, imageH, view, size, pos, invert }: {
  mode: CompareMode;
  other: ImageBitmap | null;
  otherImageW: number;
  m: Mat;
  diff: ImageBitmap | null;
  imageW: number;
  imageH: number;
  view: Viewport;
  size: { w: number; h: number };
  /** Położenie kurtyny (0–1 szerokości okna). */
  pos: number;
  invert: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(size.w * dpr)), H = Math.max(1, Math.round(size.h * dpr));
    if (c.width !== W) c.width = W;
    if (c.height !== H) c.height = H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (mode === "curtain") {
      ctx.beginPath();
      ctx.rect(0, 0, W * pos, H);
      ctx.clip();
    }
    const k = view.scale * dpr;
    ctx.setTransform(k, 0, 0, k, view.tx * dpr, view.ty * dpr);
    if (mode === "diff") {
      if (diff) ctx.drawImage(diff, 0, 0, imageW, imageH);
    } else if (other) {
      ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      const r = otherImageW / other.width;
      if (mode === "curtain") {
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, otherImageW, other.height * r);
      }
      ctx.globalAlpha = mode === "overlay" ? 0.55 : 1;
      ctx.drawImage(other, 0, 0, other.width * r, other.height * r);
    }
    ctx.restore();
    if (mode === "curtain") {
      ctx.fillStyle = getComputedStyle(c).getPropertyValue("--primary").trim() || "black";
      ctx.fillRect(W * pos - dpr, 0, 2 * dpr, H);
    }
  }, [mode, other, otherImageW, m, diff, imageW, imageH, view, size.w, size.h, pos]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="plan-compare"
      data-mode={mode}
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ mixBlendMode: mode === "overlay" ? "multiply" : undefined, filter: invert ? "invert(1) hue-rotate(180deg)" : undefined }}
    />
  );
}
