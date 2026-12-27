import { useState } from "react";
import { toast } from "sonner";
import { isElectricSystem, PLAN_ROUTE_POINTS_MAX, type PipeRoute, type PlanPoint, type SystemType } from "@/lib/plans/model";
import { newPlanId, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import { snapAngle, systemsFor } from "@/lib/plans/systems";
import { usePlanTrades } from "../planTrades";

/**
 * Narzędzie „Trasa”: szkic (płaska lista x, y), instalacja nowej trasy, prowadzenie co 45° i punkt pod kursorem.
 * `onSaved` dostaje id zapisanej trasy — edytor wraca wtedy do „Zaznacz” z nią zaznaczoną.
 */
export function useRouteTool(pid: string, onSaved: (id: string) => void) {
  const [draft, setDraft] = useState<number[]>([]);
  const trades = usePlanTrades();
  // Bez wyboru — pierwsza instalacja branży; budowa planu może się wczytać dopiero po otwarciu edytora.
  const [chosen, setSystem] = useState<SystemType | null>(null);
  const system = chosen ?? systemsFor(trades)[0];
  /** Rodzaj przewodu zostaje dla kolejnych tras: jeden obwód to zwykle kilka odcinków. */
  const [cable, setCable] = useState("");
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
    const route: PipeRoute = { id: newPlanId("route"), system, ...(isElectricSystem(system) && cable.trim() ? { cable: cable.trim() } : {}), pts: draft, source: "manual", verified: true, at: Date.now() };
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

  return { draft, system, setSystem, cable, setCable, snap, setSnap, hover, setHover, addPoint, undoPoint, finish, reset, onKey };
}
