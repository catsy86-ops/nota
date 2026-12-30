import { dayKey } from "@/lib/dayKey";
import { currentAndNextShift, shiftOccurrencesOn } from "@/lib/shifts/summary";
import type { ShiftData } from "@/lib/shifts/model";
import { shiftStore } from "@/lib/shifts/store";

const dayKeyOf = (d: Date) => dayKey(d);

/**
 * Terminy względem grafiku (T-2): zwykłe terminy, bez powiązania z grafikiem. Liczone w chwili otwarcia pickera;
 * późniejsza zmiana grafiku nie przesuwa zapisanego terminu. Bez danych grafiku (albo bez zmiany) nie ma pozycji.
 */
export function shiftPresets(data: ShiftData, now: Date): { label: string; at: Date }[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const out: { label: string; at: Date }[] = [];
  const today = currentAndNextShift(data, startOfToday).next;
  // Przy dwóch zmianach dnia: po późniejszej.
  const ends = today && today.dayKey === dayKeyOf(startOfToday) ? shiftOccurrencesOn(data, today.dayKey).map((o) => o.end.getTime()) : [];
  const end = Math.max(0, ...ends);
  if (end > now.getTime()) out.push({ label: "Po dzisiejszej zmianie", at: new Date(end) });
  const tomorrow = currentAndNextShift(data, startOfTomorrow).next;
  if (tomorrow && tomorrow.dayKey === dayKeyOf(startOfTomorrow)) {
    out.push({ label: "30 min przed jutrzejszą zmianą", at: new Date(tomorrow.start.getTime() - 30 * 60_000) });
  }
  return out;
}

/** Presety z aktywnego grafiku w tej chwili — dla `useShiftPresets` (moduł ładowany leniwie). */
export function currentShiftPresets(now: Date): { label: string; at: Date }[] {
  return shiftPresets(shiftStore.get(), now);
}
