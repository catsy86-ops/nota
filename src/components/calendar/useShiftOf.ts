import { useMemo } from "react";
import { dayShifts, dayShiftType, useShifts, type DayShiftType } from "@/lib/shifts";

/** Zmiana z Grafiku danego dnia; druga zmiana jest w polu `second`. Typy liczone raz na zmianę danych: `dayShiftType` tworzy nowy obiekt, a `memo(DayCell)` porównuje referencje. */
export function useShiftOf(): (key: string) => DayShiftType | undefined {
  const shifts = useShifts();
  return useMemo(() => {
    const types = new Map(shifts.types.map((t) => [t.id, t]));
    const resolved = new Map<string, DayShiftType>();
    for (const key of Object.keys(shifts.days)) {
      const day = dayShiftType(dayShifts(shifts, types, key));
      if (day) resolved.set(key, day);
    }
    return (key: string) => resolved.get(key);
  }, [shifts]);
}
