import { useState } from "react";
import { Plus, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { EXERCISES, exerciseById } from "@/lib/training/catalog";
import { planLine, TRAINING_REPS_MAX, type PlanDay } from "@/lib/training/model";
import { addPlanDay, removePlanDay, restorePlanDay, useCustomExercises } from "@/lib/training/store";
import { toastWithUndo } from "@/lib/undoToast";
import { AnimatePresence, m as motion } from "framer-motion";
import { listItemMotion } from "@/lib/cardMotion";
import { useMotionPref } from "@/hooks/useMotionPref";
import { parseNum } from "./trainingFormat";

/** C1.2: wydzielone z `TrainingSection.tsx` bez zmian zachowania. */

export function PlanList({ plans }: { plans: PlanDay[] }) {
  const rowMotion = listItemMotion(useMotionPref().reduced);
  if (plans.length === 0) return null;
  return (
    <div className="space-y-2" data-testid="training-plans">
      <h3 className="section-caps">Plan dni</h3>
      <ul className="divide-y divide-border/50">
        <AnimatePresence initial={false}>
        {plans.map((p) => (
          <motion.li key={p.id} {...rowMotion} className="flex items-start gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{planLine(p)}</p>
              <p className="ui-hint">{p.exerciseIds.map((id) => exerciseById(id)?.name ?? id).join(" · ")}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="coarse:h-11"
              aria-label={`Usuń dzień: ${p.name}`}
              onClick={() => {
                const prev = removePlanDay(p.id);
                if (prev) toastWithUndo("Usunięto dzień planu", () => restorePlanDay(prev), { description: prev.name });
              }}
            >
              <Trash className="size-4" aria-hidden />
            </Button>
          </motion.li>
        ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

/** Formularz zwinięty (U4.4): lista wszystkich ćwiczeń zajmowała dwa ekrany telefonu, zanim powstał pierwszy plan. */
export function AddPlanForm({ first }: { first: boolean }) {
  const [open, setOpen] = useState(false);
  // Po zwinięciu fokus wraca na przycisk, zamiast ginąć razem z formularzem.
  const [returned, setReturned] = useState(false);
  const fold = () => { setReturned(true); setOpen(false); };
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [targetSets, setTargetSets] = useState("3");
  const [targetReps, setTargetReps] = useState("10");
  const custom = useCustomExercises();
  const sets = parseNum(targetSets, 10, true);
  const reps = parseNum(targetReps, TRAINING_REPS_MAX, true);
  const valid = name.trim().length > 0 && picked.length > 0 && sets !== null && sets !== undefined && reps !== null && reps !== undefined;

  const save = () => {
    if (!valid) return;
    if (!addPlanDay({ name, exerciseIds: picked, targetSets: sets as number, targetReps: reps as number })) return;
    setName("");
    setPicked([]);
    fold();
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-4">
        {first && <p className="ui-hint">Nie masz jeszcze planu dni</p>}
        <Button type="button" variant="outline" size="sm" className="gap-1.5 coarse:h-11" aria-expanded={false} autoFocus={returned} onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden />Nowy dzień planu
        </Button>
      </div>
    );
  }

  return (
    <form className="space-y-3 border-t border-dashed border-border pt-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p className="ui-hint font-medium">Dodaj dzień planu</p>
      <Input autoFocus aria-label="Nazwa dnia planu" placeholder="np. Klatka i triceps" value={name} onChange={(e) => setName(e.target.value)} />
      <fieldset className="space-y-1">
        <legend className="sr-only">Ćwiczenia w dniu</legend>
        {[...EXERCISES, ...custom].map((e) => (
          <label key={e.id} className="flex items-center gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={picked.includes(e.id)}
              onCheckedChange={(v) => setPicked(v === true ? [...picked, e.id].slice(0, 12) : picked.filter((x) => x !== e.id))}
              className="coarse:h-6 coarse:w-6"
            />
            {e.name}
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1"><span className="ui-hint">Serie</span>
          <Input inputMode="numeric" aria-label="Cel: serie" aria-invalid={sets === null} value={targetSets} onChange={(e) => setTargetSets(e.target.value)} />
        </label>
        <label className="space-y-1"><span className="ui-hint">Powtórki</span>
          <Input inputMode="numeric" aria-label="Cel: powtórki" aria-invalid={reps === null} value={targetReps} onChange={(e) => setTargetReps(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!valid} className="coarse:h-11">Dodaj dzień planu</Button>
        <Button type="button" variant="ghost" size="sm" className="coarse:h-11" aria-expanded onClick={fold}>Zwiń formularz</Button>
      </div>
    </form>
  );
}
