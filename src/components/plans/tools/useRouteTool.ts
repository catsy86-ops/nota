import { useState } from "react";
import { toast } from "sonner";
import { PLAN_ROUTE_POINTS_MAX, type PipeRoute, type PlanPoint, type SystemType } from "@/lib/plans/model";
import { newPlanId, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import { snapAngle } from "@/lib/plans/systems";

/**
 * Narzędzie „Trasa”: szkic (płaska lista x, y), instalacja nowej trasy, prowadzenie co 45° i punkt pod kursorem.
 * `onSaved` dostaje id zapisanej trasy — edytor wraca wtedy do „Zaznacz” z nią zaznaczoną.
 */
export function useRouteTool(pid: string, onSaved: (id: string) => void) {
  const [draft, setDraft] = useState<number[]>([]);
  const [system, setSystem] = useState<SystemType>("cold");
  const [snap, setSnap] = useState(false);
  const [hover, setHover] = useState<PlanPoint | null>(null);

  const addPoint = (p: PlanPoint) => {
    setDraft((d) => {
      if (d.length >= PLAN_ROUTE_POINTS_MAX * 2) return d;
      const q = snap && d.length >= 2 ? snapAngle({ x: d[d.length - 2], y: d[d.length - 1] }, p) : p;
      return [...d, Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10];
    });
  };

  const undoPoint = () => setDraft((d) => d.slice(0, -2));
  const reset = () => { setDraft([]); setHover(null); };

  const finish = () => {
    if (draft.length < 4) return;
    const route: PipeRoute = { id: newPlanId("route"), system, pts: draft, source: "manual", verified: true, at: Date.now() };
    stopPlansCapture();
    if (!savePlanEntity("r", pid, route)) { toast.error("Nie udało się zapisać trasy (limit 500 tras w analizie)"); return; }
    reset();
    onSaved(route.id);
  };

  /** Klawiatura w celowniku: spacja dodaje punkt, Backspace cofa, Enter kończy. */
  const onKey = (key: string, center: PlanPoint) => {
    if (key === " ") { addPoint(center); return true; }
    if (key === "Backspace") { undoPoint(); return true; }
    if (key === "Enter") { finish(); return true; }
    return false;
  };

  return { draft, system, setSystem, snap, setSnap, hover, setHover, addPoint, undoPoint, finish, reset, onKey };
}
