import { useRef } from "react";

export type PanelSize = "s" | "m" | "l";
const ORDER: PanelSize[] = ["s", "m", "l"];
/** Ile pikseli przeciągnięcia to jeden stopień wysokości. */
const STEP_PX = 40;

/** Stopień po przeciągnięciu o `dy` pikseli (w górę ujemne) — w górę powiększa, w dół zmniejsza, bez wyjścia poza skalę. */
export function panelSizeAfterDrag(size: PanelSize, dy: number): PanelSize {
  const steps = Math.trunc(-dy / STEP_PX);
  return ORDER[Math.max(0, Math.min(ORDER.length - 1, ORDER.indexOf(size) + steps))];
}

/** Stuknięcie przełącza po kolei: mały → średni → duży → mały. */
export function nextPanelSize(size: PanelSize): PanelSize {
  return ORDER[(ORDER.indexOf(size) + 1) % ORDER.length];
}

/**
 * Uchwyt panelu edytora na telefonie (plan końcowy P1): przeciągnięcie zmienia wysokość o stopień na 40 px, stuknięcie
 * przełącza po kolei. Klik po przeciągnięciu jest pomijany (`dragged`).
 */
export function usePanelHandle(setSize: (f: (s: PanelSize) => PanelSize) => void) {
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent) => { start.current = e.clientY; dragged.current = false; },
    onPointerUp: (e: React.PointerEvent) => {
      const y0 = start.current;
      start.current = null;
      if (y0 === null || Math.abs(y0 - e.clientY) < STEP_PX) return;
      dragged.current = true;
      setSize((s) => panelSizeAfterDrag(s, e.clientY - y0));
    },
    onClick: () => {
      if (dragged.current) { dragged.current = false; return; }
      setSize(nextPanelSize);
    },
  };
}
