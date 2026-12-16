import { removePlanEntity, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import type { EntityKind } from "@/lib/plans/yPlans";
import { toastWithUndo } from "@/lib/undoToast";

/** Usuwa encję analizy jako osobny krok „Cofnij” i pokazuje komunikat z „Cofnij”, który ją przywraca. */
export function removeWithUndo(kind: EntityKind, pid: string, id: string, message: string) {
  stopPlansCapture();
  const removed = removePlanEntity(kind, pid, id);
  if (removed) toastWithUndo(message, () => savePlanEntity(kind, pid, removed));
}
