import type { CSSProperties } from "react";

/**
 * Wypełnienie paska postępu przez `transform`, nie `width` (`docs/ruch.md`): przesunięcie nie przelicza układu.
 * Tor paska musi mieć `overflow-hidden`, a wypełnienie `transition-transform`. Kilka odcinków obok siebie dalej używa `width`, bez animacji.
 */
export function barFill(percent: number): CSSProperties {
  const p = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  return { width: "100%", transform: `translateX(${p - 100}%)` };
}
