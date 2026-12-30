import type { View } from "@/lib/types/view";
import { setBottomSlot, type BottomSlotView } from "@/lib/bottomSlot";
import { setTodayCard } from "@/lib/todayCards";
import { hiddenViewsStore, isViewShown, type HideableView } from "@/lib/hiddenViews";
import { isStoreBuild } from "@/lib/native/platform";
import { startViewStore } from "@/lib/startView";
import { learnShownStore } from "@/lib/study/learnShown";

/**
 * „Do czego użyjesz NOTEK?” (krok 4.1): odpowiedź z samouczka ustawia działy i dolny pasek. Nie ma własnego zapisu —
 * to te same ustawienia, co Ustawienia → Wygląd → „Działy na pasku”, więc wybór odczytuje się z nich (`purposeOf`).
 */
export const PURPOSES = ["notes", "work", "all"] as const;
export type Purpose = (typeof PURPOSES)[number];

const SETUP: Record<Purpose, { hidden: readonly HideableView[]; slot: BottomSlotView }> = {
  notes: { hidden: ["shifts", "study", "debts", "cwiczenia", "plans"], slot: "reminders" },
  work: { hidden: ["debts", "cwiczenia"], slot: "study" },
  all: { hidden: [], slot: "reminders" },
};

/** Odpowiedź, która pasuje do obecnych ustawień; `null` = działy ułożone po swojemu. */
export const purposeOf = (hidden: readonly View[]): Purpose | null =>
  PURPOSES.find((p) => SETUP[p].hidden.length === hidden.length && SETUP[p].hidden.every((v) => hidden.includes(v))) ?? null;

/** Ustawia działy i pasek. Ta sama odpowiedź drugi raz nic nie zmienia, więc własny wybór paska zostaje. */
export function applyPurpose(p: Purpose): void {
  const before = purposeOf(hiddenViewsStore.get());
  if (before === p) return;
  hiddenViewsStore.set([...SETUP[p].hidden]);
  setBottomSlot(SETUP[p].slot);
  // „Trening mózgu” nie pasuje do samej pracy na budowie; wraca, gdy odpowiedź się zmieni.
  if (p === "work") setTodayCard("brainTraining", false);
  else if (before === "work") setTodayCard("brainTraining", true);
  // Wersja z Google Play jest dla fachowca: „Praca” otwiera się na start i nie pokazuje Nauki.
  if (isStoreBuild() && (p === "work" || before === "work")) {
    startViewStore.set(p === "work" ? "study" : "last");
    learnShownStore.set(p !== "work");
  }
}

/** Karta „Gotowe”: gdzie są działy, które zostały. Na telefonie na pasku stoi Dziś i jeden wybrany dział. */
export function whereTips(hidden: readonly View[], slot: BottomSlotView, phone: boolean): { id: string; label: string; where: string }[] {
  const all = [{ id: "today", label: "Dziś" }, { id: "study", label: "Praca" }, { id: "reminders", label: "Terminy" }, { id: "shifts", label: "Grafik" }] as const;
  return all.filter((v) => isViewShown(hidden, v.id)).map((v) => ({
    ...v, where: !phone ? "w panelu po lewej" : v.id === "today" || v.id === slot ? "na dolnym pasku" : "w menu „Więcej”",
  }));
}

