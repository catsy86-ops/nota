import { useMemo } from "react";
import { dayType, useShifts, type ShiftType } from "@/lib/shifts";

/** Zmiana z Grafiku danego dnia. Typy liczone raz na zmianę danych: `dayType` tworzy nowy obiekt, a `memo(DayCell)` porównuje referencje. */
export function useShiftOf(): (key: string) => ShiftType | undefined {
  const shifts = useShifts();
  return useMemo(() => {
    const types = new Map(shifts.types.map((t) => [t.id, t]));
    const resolved = new Map<string, ShiftType>();
    for (const [key, entry] of Object.entries(shifts.days)) {
      const base = types.get(entry.type);
      if (base) resolved.set(key, dayType(base, entry));
    }
    return (key: string) => resolved.get(key);
  }, [shifts]);
}
