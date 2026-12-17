import { detectLines, type DetectOptions } from "@/lib/plans/detect/lines";
import { pixelDiff } from "@/lib/plans/compare";

/**
 * Metody Workera propozycji tras (Analizator planów, faza 5). Osobno od pliku Workera, żeby dały się
 * testować w jsdom. Piksele przychodzą jako `Uint8ClampedArray` (kopiowany przez `postMessage`).
 */
export const planDetectHandlers = {
  detect: (rgba: Uint8ClampedArray, w: number, h: number, opts: DetectOptions) => detectLines(rgba, w, h, opts),
  /** Różnica pikseli wyrównanych wersji planu (P7 planu końcowego). */
  diff: (current: Uint8ClampedArray, other: Uint8ClampedArray) => pixelDiff(current, other),
};

export type PlanDetectHandlers = typeof planDetectHandlers;
