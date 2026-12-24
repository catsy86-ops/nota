import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { bottomSlotStore, type BottomSlotView } from "@/lib/bottomSlot";
import { startViewStore, type StartView } from "@/lib/startView";

/**
 * W0.1 (`docs-zrobione/plan-praca-w-pracy-2026-12-06.md`): karta „Ustaw Pracę pod robotę” zbiera ustawienia rozsiane po
 * Wyglądzie i Ogólnych. Zamknięta raz („Nie teraz” albo „Gotowe”) nie wraca; przełączniki zostają w Ustawieniach.
 * Zapis na tym urządzeniu.
 */
export const workSetupDoneStore = createPersistedStore<boolean>(PRACA.workSetupDone, false, {
  merge: (defaults, stored) => (typeof stored === "boolean" ? stored : defaults),
});
export const useWorkSetupDone = () => workSetupDoneStore.use();

/**
 * Przełącznik „wartość `on` albo wcześniejszy wybór” nad magazynem z wyborem (pasek, widok startowy). Włączenie
 * zapamiętuje wcześniejszy wybór (np. Kalendarz, „Ostatni widok”), wyłączenie do niego wraca — w pamięci karty;
 * po przeładowaniu wyłączenie wraca do `fallback`.
 */
function rememberingToggle<T>(store: { get(): T; set(v: T): void }, on: T, fallback: T): (enable: boolean) => void {
  let before = fallback;
  return (enable) => {
    const cur = store.get();
    if (enable) { if (cur !== on) before = cur; store.set(on); }
    else if (cur === on) store.set(before === on ? fallback : before);
  };
}

/** Praca na czwartej pozycji dolnego paska. */
export const setWorkInBottomBar = rememberingToggle<BottomSlotView>(bottomSlotStore, "study", "reminders");
/** Otwieranie aplikacji w Pracy (D-1). */
export const setOpenInWork = rememberingToggle<StartView>(startViewStore, "study", "last");
