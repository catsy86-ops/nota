import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PLAN_MARK_POINTS_MAX, type MeasureShape, type PlanMark, type PlanPoint } from "@/lib/plans/model";
import { newPlanId, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import { measure } from "@/lib/plans/measure";
import { buildSnapIndex, polylineSegments, snapPoint, type SnapIndex, type SnapResult } from "@/lib/plans/snap";

/** Promień przyciągania w pikselach EKRANU (palec ok. 3 mm, kursor mniej). */
export const SNAP_PX = 14;
/** Kształty z ustaloną liczbą punktów — po ostatnim punkcie pomiar jest gotowy, następne stuknięcie zaczyna nowy. */
const FIXED: Partial<Record<MeasureShape, number>> = { length: 2, angle: 3 };

/**
 * Narzędzie „Pomiar” (plan końcowy P4): punkty przyciągane do rysunku (odcinki PDF), tras i zapisanych znaczników;
 * wynik na żywo, „Zapisz pomiar” tworzy znacznik `a␁pid␁id`. `aim` — punkt pod palcem albo kursorem (lupa i podgląd).
 */
export function useMeasureTool(pid: string, lines: readonly (readonly number[])[], drawing: Float32Array | null) {
  const [shape, setShapeState] = useState<MeasureShape>("length");
  const [pts, setPts] = useState<number[]>([]);
  const [aim, setAim] = useState<SnapResult | null>(null);
  const [snapOn, setSnapOn] = useState(true);

  // Indeksy osobno: rysunek PDF (duży, stały) i trasy ze znacznikami (zmieniają się przy edycji).
  const drawingIndex = useMemo(() => (drawing && drawing.length ? buildSnapIndex(drawing) : null), [drawing]);
  const linesIndex = useMemo(() => buildSnapIndex(polylineSegments(lines)), [lines]);
  const indexes = useMemo(() => [drawingIndex, linesIndex].filter((i): i is SnapIndex => !!i), [drawingIndex, linesIndex]);

  const fixed = FIXED[shape];
  const done = fixed !== undefined && pts.length / 2 >= fixed;

  /** Punkt po przyciąganiu (`scale` — skala widoku, promień liczony na ekranie). */
  const resolve = (p: PlanPoint, scale: number): SnapResult => {
    const anchor = pts.length >= 2 && !done ? { x: pts[pts.length - 2], y: pts[pts.length - 1] } : null;
    const s = snapOn ? snapPoint(indexes, p, SNAP_PX / scale, anchor) : null;
    return s ?? { x: p.x, y: p.y, kind: "nearest" };
  };

  const add = (p: PlanPoint, scale: number) => {
    const s = resolve(p, scale);
    const q = [Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10];
    setPts((d) => (done ? q : d.length >= PLAN_MARK_POINTS_MAX * 2 ? d : [...d, ...q]));
  };

  const setShape = (s: MeasureShape) => { setShapeState(s); setPts([]); };
  const undoPoint = () => setPts((d) => d.slice(0, -2));
  const reset = () => { setPts([]); setAim(null); };
  const minPoints = shape === "area" || shape === "angle" ? 3 : 2;
  const ready = pts.length / 2 >= minPoints;
  const result = useMemo(() => measure(shape, pts), [shape, pts]);

  const save = () => {
    if (!ready) return;
    const mark: PlanMark = { id: newPlanId("mark"), type: "measure", shape, pts, at: Date.now() };
    stopPlansCapture();
    if (!savePlanEntity("a", pid, mark)) { toast.error("Nie udało się zapisać pomiaru (limit 500 znaczników w analizie)"); return; }
    setPts([]);
    toast.success("Zapisano pomiar");
  };

  /** Klawiatura w celowniku: spacja dodaje punkt, Backspace cofa, Enter zapisuje. */
  const onKey = (key: string, center: PlanPoint, scale: number) => {
    if (key === " ") { add(center, scale); return true; }
    if (key === "Backspace") { undoPoint(); return true; }
    if (key === "Enter") { save(); return true; }
    return false;
  };

  return { shape, setShape, pts, aim, setAim, snapOn, setSnapOn, resolve, add, undoPoint, reset, ready, result, save, onKey };
}
