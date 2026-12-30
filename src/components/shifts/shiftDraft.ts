import { useState } from "react";
import { dayType, holidayName, isAbsence, isWorkType, shiftHours, shiftMinutes, shiftsOverlap, type DayEntry, type ShiftHours, type ShiftType } from "@/lib/shifts";
import { parseDayKey } from "@/lib/week";

export const HM = /^([01]?\d|2[0-3]):[0-5]\d$/;
const LONG_SHIFT_MINUTES = 16 * 60;

/** Godziny wpisane ręcznie dla dnia: ciągi z pól, żeby dało się je dopisywać bez walidacji w trakcie. */
export interface HoursDraft { start: string; end: string; breakMin: string }

interface Values {
  /** Wpis, od którego zaczął się formularz. */
  entry: DayEntry | undefined;
  typeId: string | null;
  extra: number;
  note: string;
  offSchedule: boolean;
  inLieu: boolean;
  timeOffOn: boolean;
  timeOffRate: 1 | 1.5;
  /** Ręczne godziny tego dnia; `null` = godziny rodzaju (albo zapisane z dnia). */
  custom: HoursDraft | null;
}

const valuesOf = (entry: DayEntry | undefined, typeId: string | null = entry?.type ?? null): Values => ({
  entry,
  typeId,
  extra: entry?.extraMin ?? 0,
  note: entry?.note ?? "",
  offSchedule: entry?.offSchedule === true,
  inLieu: entry?.inLieu === true,
  timeOffOn: entry?.timeOff !== undefined,
  timeOffRate: entry?.timeOff ?? 1,
  custom: entry?.customHours && entry.hours
    ? { start: entry.hours.start, end: entry.hours.end, breakMin: String(entry.hours.breakMin) }
    : null,
});

/**
 * Pola jednej zmiany w oknie dnia (`DayDialog` ma ich dwa zestawy). Startują od wpisu z chwili otwarcia, więc zmiana
 * z innej karty nie nadpisuje tego, co ktoś akurat pisze.
 */
export function useShiftDraft(initial: DayEntry | undefined, dayKey: string, types: ShiftType[]) {
  const [v, setV] = useState(() => valuesOf(initial));
  const patch = (next: Partial<Values>) => setV((prev) => ({ ...prev, ...next }));
  const { entry, typeId, custom, extra } = v;

  const base = types.find((t) => t.id === typeId);
  // Ten sam rodzaj co w zapisie: godziny z tamtego dnia (jeśli rodzaj później zmienił godziny).
  // Godziny wpisane ręcznie to osobny stan (`custom`), nie godziny rodzaju.
  const keepHours = typeId === entry?.type && !entry?.customHours ? entry?.hours : undefined;
  const stored = base && dayType(base, { hours: keepHours });
  const customOk = !!custom && HM.test(custom.start) && HM.test(custom.end) && custom.start !== custom.end
    && custom.breakMin !== "" && Number.isInteger(Number(custom.breakMin)) && Number(custom.breakMin) >= 0;
  const customHours: ShiftHours | null = custom && customOk
    ? { start: custom.start, end: custom.end, breakMin: Number(custom.breakMin) } : null;
  // Przerwa „od” dotyczy godzin rodzaju; przy ręcznych godzinach nie ma sensu.
  const type = stored && (customHours ? { ...stored, ...customHours, breakAt: undefined } : stored);
  const isWork = !!type && isWorkType(type);
  // W niedzielę i święto „poza grafikiem” zmienia dodatek za nadgodziny, w pozostałe dni — wolne za niedzielę.
  const askOffSchedule = isWork && (parseDayKey(dayKey).getDay() === 0 || !!holidayName(dayKey));
  const askInLieu = isWork && !askOffSchedule;
  const askTimeOff = !!type && isAbsence(type);

  function editHours(change: Partial<HoursDraft>) {
    if (!stored) return;
    const next = { start: stored.start, end: stored.end, breakMin: String(stored.breakMin), ...custom, ...change };
    // Równe godzinom rodzaju = brak ręcznego nadpisania.
    const same = next.start === stored.start && next.end === stored.end && Number(next.breakMin) === stored.breakMin;
    patch({ custom: same ? null : next });
  }

  /** Wpis do zapisu; `null`, gdy wybrano „Wolne”. */
  function build(): DayEntry | null {
    if (!typeId) return null;
    return {
      type: typeId,
      ...(extra && !(type && isAbsence(type)) ? { extraMin: extra } : {}),
      ...(v.note.trim() ? { note: v.note.trim() } : {}),
      ...(askOffSchedule && v.offSchedule ? { offSchedule: true as const } : {}),
      ...(askInLieu && v.inLieu ? { inLieu: true as const } : {}),
      ...(askTimeOff && v.timeOffOn ? { timeOff: v.timeOffRate } : {}),
      // Godziny zmiany, którą nieobecność zastąpiła (`setDayShift`): od nich zależą norma i urlop.
      ...(askTimeOff && entry?.plannedMin ? { plannedMin: entry.plannedMin } : {}),
      ...(customHours && isWork ? { hours: shiftHours(customHours), customHours: true as const } : keepHours ? { hours: keepHours } : {}),
    };
  }

  return {
    ...v, patch, editHours, build,
    base, stored, type, isWork, askOffSchedule, askInLieu, askTimeOff,
    hoursInvalid: !!custom && !customOk,
    // Własne godziny: „(+1 dzień)” przy końcu przed początkiem i ostrzeżenie > 16 h, jak w oknie rodzaju (G0.6).
    customCrosses: customOk && !!custom && custom.end < custom.start,
    customLong: !!customHours && shiftMinutes(customHours) > LONG_SHIFT_MINUTES,
    pickType: (id: string | null) => patch(id === typeId ? {} : { typeId: id, custom: null }),
    /** Zaczyna formularz od nowa, z wybranym rodzajem i bez wpisu. */
    restart: (id: string | null) => setV(valuesOf(undefined, id)),
  };
}

export type ShiftDraft = ReturnType<typeof useShiftDraft>;

/** Rodzaj, od którego zaczyna się dodawanie drugiej zmiany: najpierw taki, który nie nakłada się na pierwszą. */
export function suggestSecondType(types: ShiftType[], first: ShiftType | undefined): ShiftType | undefined {
  const work = types.filter(isWorkType);
  if (!first || !isWorkType(first)) return work[0];
  return work.find((t) => !shiftsOverlap(first, t)) ?? work.find((t) => t.id !== first.id) ?? work[0];
}
