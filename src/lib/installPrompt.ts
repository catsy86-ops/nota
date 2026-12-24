import { dayKey } from "@/lib/dayKey";

/** Po tylu dniach używania pokazuje się baner (2.2). */
const DAYS_BEFORE_BANNER = 3;

/**
 * Czy za użytkownikiem są już trzy dni używania: różne dni sprzed dzisiaj, w których powstała albo zmieniła się notatka.
 * Liczone z notatek, bez osobnego licznika w pamięci. Dzień samego przeglądania się nie liczy.
 */
export function usedLongEnough(notes: readonly { createdAt: number; updatedAt: number }[], now = Date.now()): boolean {
  const today = dayKey(now);
  const days = new Set<string>();
  for (const n of notes) {
    for (const at of [n.createdAt, n.updatedAt]) {
      const day = dayKey(at);
      if (day < today) days.add(day);
    }
    if (days.size >= DAYS_BEFORE_BANNER) return true;
  }
  return false;
}
