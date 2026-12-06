import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { setBottomSlot } from "@/lib/bottomSlot";
import { startViewStore } from "@/lib/startView";

/**
 * W0.1 (`docs/plan-praca-w-pracy-2026-12-06.md`): karta „Ustaw Pracę pod robotę” zbiera ustawienia rozsiane po
 * Wyglądzie i Ogólnych. Zamknięta raz („Nie teraz” albo „Gotowe”) nie wraca; przełączniki zostają w Ustawieniach.
 * Zapis na tym urządzeniu.
 */
export const workSetupDoneStore = createPersistedStore<boolean>(PRACA.workSetupDone, false, {
  merge: (defaults, stored) => (typeof stored === "boolean" ? stored : defaults),
});
export const useWorkSetupDone = () => workSetupDoneStore.use();

/** Praca na czwartej pozycji dolnego paska; wyłączenie wraca do domyślnych Terminów. */
export const setWorkInBottomBar = (on: boolean) => setBottomSlot(on ? "study" : "reminders");
/** Otwieranie aplikacji w Pracy (D-1); wyłączenie wraca do domyślnych Notatek. */
export const setOpenInWork = (on: boolean) => startViewStore.set(on ? "study" : "notes");
