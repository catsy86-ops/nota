import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { bottomSlotStore, setBottomSlot, type BottomSlotView } from "@/lib/bottomSlot";
import { startViewStore, type StartView } from "@/lib/startView";

/**
 * W0.1 (`docs/plan-praca-w-pracy-2026-12-06.md`): karta „Ustaw Pracę pod robotę” zbiera ustawienia rozsiane po
 * Wyglądzie i Ogólnych. Zamknięta raz („Nie teraz” albo „Gotowe”) nie wraca; przełączniki zostają w Ustawieniach.
 * Zapis na tym urządzeniu.
 */
export const workSetupDoneStore = createPersistedStore<boolean>(PRACA.workSetupDone, false, {
  merge: (defaults, stored) => (typeof stored === "boolean" ? stored : defaults),
});
export const useWorkSetupDone = () => workSetupDoneStore.use();

/**
 * Włączenie zapamiętuje wcześniejszy wybór (np. Kalendarz na pasku, „Ostatni widok”), a wyłączenie do niego wraca.
 * W pamięci karty — po przeładowaniu wyłączenie wraca do wartości domyślnej.
 */
let slotBefore: BottomSlotView = "reminders";
let startBefore: StartView = "notes";

/** Praca na czwartej pozycji dolnego paska. */
export function setWorkInBottomBar(on: boolean): void {
  const cur = bottomSlotStore.get();
  if (on) { if (cur !== "study") slotBefore = cur; setBottomSlot("study"); }
  else if (cur === "study") setBottomSlot(slotBefore === "study" ? "reminders" : slotBefore);
}

/** Otwieranie aplikacji w Pracy (D-1). */
export function setOpenInWork(on: boolean): void {
  const cur = startViewStore.get();
  if (on) { if (cur !== "study") startBefore = cur; startViewStore.set("study"); }
  else if (cur === "study") startViewStore.set(startBefore === "study" ? "notes" : startBefore);
}
