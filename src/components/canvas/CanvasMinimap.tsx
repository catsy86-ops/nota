import type { PointerEvent as RPointerEvent } from "react";
import type { CanvasNode } from "@/lib/canvas/model";
import { noteColorOf, type View } from "./canvasGeometry";

const W = 168;
const H = 112;
const PAD = 40;

/**
 * Minimapa kanwy (K2 planu rozwoju): prostokąty kart i ramka widocznego obszaru. Stuknięcie albo przeciągnięcie
 * ustawia środek widoku w tym miejscu. Tylko pomoc dla myszy i palca — klawiatura ma „Pokaż wszystkie karty”,
 * więc minimapa jest ukryta przed czytnikiem ekranu.
 */
export function CanvasMinimap({ nodes, view, boardW, boardH, onCenter }: {
  nodes: readonly CanvasNode[];
  view: View;
  boardW: number;
  boardH: number;
  onCenter: (worldX: number, worldY: number) => void;
}) {
  if (nodes.length === 0 || boardW === 0) return null;
  // Widoczny obszar w układzie kanwy.
  const vx = -view.x / view.scale, vy = -view.y / view.scale, vw = boardW / view.scale, vh = boardH / view.scale;
  let x0 = vx, y0 = vy, x1 = vx + vw, y1 = vy + vh;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x + n.width); y1 = Math.max(y1, n.y + n.height);
  }
  x0 -= PAD; y0 -= PAD; x1 += PAD; y1 += PAD;
  const k = Math.min(W / (x1 - x0), H / (y1 - y0));
  const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
  const toMap = (x: number, y: number) => ({ x: ox + (x - x0) * k, y: oy + (y - y0) * k });

  function center(e: RPointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    onCenter(x0 + (e.clientX - r.left - ox) / k, y0 + (e.clientY - r.top - oy) / k);
  }

  const v = toMap(vx, vy);
  return (
    <svg
      aria-hidden
      data-testid="canvas-minimap"
      width={W}
      height={H}
      className="absolute bottom-2 right-2 z-raised hidden cursor-pointer rounded-field border border-border bg-card/90 shadow-elevation-1 sm:block"
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); center(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) center(e); }}
    >
      {nodes.map((n) => {
        const p = toMap(n.x, n.y);
        return (
          <rect key={n.id} data-note-color={noteColorOf(n.color)} x={p.x} y={p.y} width={Math.max(2, n.width * k)} height={Math.max(2, n.height * k)} rx={1.5}
            style={n.type === "group"
              ? { fill: "none", stroke: "var(--note-ink, var(--muted-foreground))", strokeDasharray: "2 2" }
              : { fill: "var(--note-ink, var(--muted-foreground))", opacity: 0.55 }} />
        );
      })}
      <rect x={v.x} y={v.y} width={vw * k} height={vh * k} rx={2} style={{ fill: "none", stroke: "var(--primary)", strokeWidth: 1.5 }} />
    </svg>
  );
}
