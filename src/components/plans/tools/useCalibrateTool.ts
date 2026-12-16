import { useState } from "react";
import { toast } from "sonner";
import type { PlanCalibration, PlanPoint } from "@/lib/plans/model";
import { setPlanCalibration, stopPlansCapture } from "@/lib/plans/plansStore";
import { toastWithUndo } from "@/lib/undoToast";

/**
 * Narzędzie „Skala”: dwa punkty znanego wymiaru i jego długość w metrach. Trzecie stuknięcie zaczyna odcinek od nowa.
 * `onSaved` — edytor wraca do „Zaznacz”.
 */
export function useCalibrateTool(pid: string, calibration: PlanCalibration | null, onSaved: () => void) {
  const [points, setPoints] = useState<PlanPoint[]>([]);

  const tap = (p: PlanPoint) => setPoints((c) => (c.length >= 2 ? [p] : [...c, p]));
  const reset = () => setPoints([]);

  const save = (meters: number) => {
    if (points.length !== 2) return;
    stopPlansCapture();
    if (setPlanCalibration(pid, { a: points[0], b: points[1], meters, at: Date.now() })) {
      toast.success("Zapisano skalę — długości tras są teraz w metrach");
      setPoints([]);
      onSaved();
    }
  };

  const clear = () => {
    const prev = calibration;
    stopPlansCapture();
    setPlanCalibration(pid, null);
    if (prev) toastWithUndo("Usunięto skalę — długości wróciły do pikseli", () => setPlanCalibration(pid, prev));
  };

  return { points, tap, reset, save, clear };
}
