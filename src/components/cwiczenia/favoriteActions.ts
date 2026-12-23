import { repinMeal, unpinMeal } from "@/lib/diet/store";
import { toastWithUndo } from "@/lib/undoToast";

/** Odpięcie ulubionego posiłku z „Cofnij” — z pigułki i z gwiazdki przy posiłku. */
export function unpinWithUndo(id: string) {
  const prev = unpinMeal(id);
  if (prev) toastWithUndo("Odpięto z ulubionych", () => repinMeal(prev), { description: prev.text });
}
