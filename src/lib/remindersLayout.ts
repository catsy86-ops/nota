import { createPersistedStore } from "@/lib/persistedStore";
import { DZIEN } from "@/lib/storage/names";

/**
 * Układ Terminów (2.6): lista na każdym ekranie, a wybór „Kafle” zapisany na tym urządzeniu.
 * `null` = nie wybrano jeszcze. Do 24.12.2026 komputer zaczynał od kafli (T-3), które przy jednym terminie
 * w grupie zostawiały większość ekranu pustą.
 */
export type RemindersLayout = "tiles" | "list";

export const remindersLayoutStore = createPersistedStore<RemindersLayout | null>(DZIEN.remindersLayout, null, {
  merge: (defaults, stored) => (stored === "tiles" || stored === "list" ? stored : defaults),
});

export const useRemindersLayoutChoice = () => remindersLayoutStore.use();

/** Układ do pokazania: wybór użytkownika, a bez niego lista. */
export function effectiveRemindersLayout(choice: RemindersLayout | null): RemindersLayout {
  return choice ?? "list";
}

export function setRemindersLayout(layout: RemindersLayout): void {
  remindersLayoutStore.set(layout);
}
