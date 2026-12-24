import { isMotionReduced } from "@/lib/motionPref";

/**
 * Wejście do poświaty i smugi. Położenie kafla (`centerOf`, `pointOfNote`) czyta się od razu, bo kafel zaraz znika;
 * samo rysowanie (`glowTrailEffects.ts`) pobiera się przy pierwszym użyciu, poza paczką startową.
 */

export type Point = { x: number; y: number };

export type GlowKind = "create" | "archive" | "trash" | "move";

function enabled(): boolean {
  return typeof document !== "undefined" && !isMotionReduced();
}

/** Center point of an element, or null if it isn't on screen. */
export function centerOf(el: Element | null | undefined): Point | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function pointOfNote(id: string): Point | null {
  return centerOf(document.querySelector(`[data-note-id="${CSS.escape(id)}"]`));
}

const effects = () => import("@/lib/glowTrailEffects");

/** Soft radial pulse that blooms and fades at a point. */
export function glowPulse(at: Point, kind?: GlowKind, size?: number) {
  if (enabled()) void effects().then((m) => m.glowPulse(at, kind, size)).catch(() => {});
}

/** Comet-like streak travelling from one point to another. */
export function glowStreak(from: Point, to: Point, kind?: GlowKind) {
  if (enabled()) void effects().then((m) => m.glowStreak(from, to, kind)).catch(() => {});
}

/** Convenience: glow at a note card (falls back to a viewport point). */
export function glowAtNote(id: string, kind: GlowKind, fallback?: Point | null) {
  const p = pointOfNote(id) || fallback;
  if (p) glowPulse(p, kind);
}

