import { useState } from "react";
import { Button } from "@/components/ui/button";
import { dailyBest, type ProgressMetric } from "@/lib/training/records";
import type { TrainingEntry } from "@/lib/training/model";
import { WeightChart } from "./WeightChart";

const METRICS: { id: ProgressMetric; label: string; series: string }[] = [
  { id: "kg", label: "Ciężar", series: "Najcięższa seria" },
  { id: "max", label: "Szacowane maksimum", series: "Szacowane maksimum na 1 powtórzenie" },
];

/** CW1: progres jednego ćwiczenia na osi dat — ten sam wykres co masa ciała, jeden punkt na dzień treningu. */
export function ExerciseChart({ entries }: { entries: TrainingEntry[] }) {
  const [metric, setMetric] = useState<ProgressMetric>("kg");
  // Miary bez co najmniej dwóch dni nie ma jak porównać (np. same serie po 15 powtórzeń nie dają maksimum).
  const usable = METRICS.map((m) => ({ ...m, points: dailyBest(entries, m.id) })).filter((m) => m.points.length >= 2);
  const shown = usable.find((m) => m.id === metric) ?? usable[0];
  if (!shown) return null;
  return (
    <div className="space-y-2" data-testid="exercise-chart">
      {usable.length > 1 && (
        <div role="group" aria-label="Co pokazuje wykres" className="flex flex-wrap gap-1">
          {usable.map((m) => (
            <Button key={m.id} type="button" size="sm" variant={m.id === shown.id ? "secondary" : "ghost"} className="coarse:h-11" aria-pressed={m.id === shown.id} onClick={() => setMetric(m.id)}>
              {m.label}
            </Button>
          ))}
        </div>
      )}
      <WeightChart entries={shown.points.map((p) => ({ ...p, created: 0 }))} label={shown.series} noun={["trening", "treningi", "treningów"]} empty="Brak treningów" ranges={[90, 365]} />
    </div>
  );
}
