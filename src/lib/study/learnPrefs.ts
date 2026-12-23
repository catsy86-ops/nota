import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";

/** NA1: ile nowych pytań dziennie dołącza do rundy „Na dziś”; 0 = same powtórki. Tylko to urządzenie. */
export const NEW_PER_DAY = [0, 3, 5, 10] as const;

export const newPerDayStore = createPersistedStore<number>(PRACA.newPerDay, 0, {
  merge: (def, stored) => (NEW_PER_DAY.some((n) => n === stored) ? (stored as number) : def),
});
