import { useCallback } from "react";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { restoreDays, secondShiftKey, setDayEntry, setDayShift, shiftHours, shiftStore, type DayEntry, type ShiftHours, type ShiftType } from "@/lib/shifts";
import { parseDayKey } from "@/lib/week";
import { toastWithUndo } from "@/lib/undoToast";
import type { Brush } from "./BrushBar";

/** Krótka data dnia do komunikatów czytnika (np. „5 paź”). */
export const shortDate = (key: string) => format(parseDayKey(key), "d MMM", { locale: pl });

interface ShiftPaintDeps {
  brush: Brush;
  activeHours: ShiftHours | null;
  typesById: Map<string, ShiftType>;
  /** `second` — druga zmiana, którą malowanie zdjęło razem z pierwszą. */
  toastReplaced: (key: string, previous: DayEntry, nextId: string, second?: DayEntry) => void;
  setOpenDay: (key: string | null) => void;
  setAnnounce: (text: string) => void;
}

/**
 * Stuknięcie dnia w Grafiku (G3.2): pędzel nanosi zmianę, godziny albo czyści dzień, a „inspect” otwiera dzień.
 * Wydzielone z `ShiftsView` bez zmiany zachowania.
 * Dzień z dwiema zmianami: pędzel zmienia pierwszą, ten sam rodzaj drugi raz zdejmuje tylko ją (druga wchodzi na jej miejsce),
 * a gumka czyści cały dzień; po obu jest „Cofnij”.
 */
export function useShiftPaint({ brush, activeHours, typesById, toastReplaced, setOpenDay, setAnnounce }: ShiftPaintDeps) {
  return useCallback((key: string) => {
    // Rodzaj spoza bieżącego grafiku nie może trafić do dnia: byłby wpisem, którego nikt nie pokaże.
    if (brush.kind === "inspect" || (brush.kind === "type" && !typesById.has(brush.id))) return setOpenDay(key);
    const entry = shiftStore.get().days[key];
    const second = shiftStore.get().second?.[key];
    const undoBoth = () => restoreDays({ [key]: entry ?? null, [secondShiftKey(key)]: second ?? null });
    const removeFirst = () => {
      setDayEntry(key, null);
      setAnnounce(`${shortDate(key)}: usunięto jedną z dwóch zmian`);
      toastWithUndo(`Usunięto jedną z dwóch zmian: ${shortDate(key)}`, undoBoth);
    };
    // Ta sama zmiana drugi raz = zdejmij ją — szybka poprawka bez sięgania po gumkę.
    if (brush.kind === "type" && activeHours) {
      const h = shiftHours(activeHours);
      const same = entry?.type === brush.id && entry.customHours && entry.hours
        && entry.hours.start === h.start && entry.hours.end === h.end && entry.hours.breakMin === h.breakMin;
      if (same) { if (second) removeFirst(); else setDayShift(key, null); return; }
      // Te same szczegóły dnia co przy zwykłym pędzlu (plan 1.4); godziny zastępuje wpisany przed chwilą zakres.
      setDayEntry(key, {
        type: brush.id,
        ...(entry?.note ? { note: entry.note } : {}),
        ...(entry?.extraMin ? { extraMin: entry.extraMin } : {}),
        ...(entry?.offSchedule ? { offSchedule: true as const } : {}),
        ...(entry?.inLieu ? { inLieu: true as const } : {}),
        hours: h,
        customHours: true,
      });
      setAnnounce(`${shortDate(key)}: ${typesById.get(brush.id)?.name ?? "zmiana"} ${h.start}–${h.end}`);
      // Nadpisanie istniejącego wpisu — dajemy Cofnij, bo malowanie nie ma gumki na jeden dzień.
      if (entry) toastReplaced(key, entry, brush.id);
      return;
    }
    if (second && brush.kind === "type" && entry?.type === brush.id) return removeFirst();
    const clear = brush.kind === "erase" || entry?.type === brush.id;
    setDayShift(key, clear ? null : brush.id);
    setAnnounce(clear ? `${shortDate(key)}: wyczyszczono` : `${shortDate(key)}: ${typesById.get(brush.id)?.name ?? "zmiana"}`);
    if (!clear && entry && entry.type !== brush.id) toastReplaced(key, entry, brush.id, shiftStore.get().second?.[key] ? undefined : second);
    // Notatki i odchylenia nie da się odtworzyć jednym stuknięciem — stąd „Cofnij”.
    if (clear && second) toastWithUndo(`Wyczyszczono obie zmiany: ${shortDate(key)}`, undoBoth);
    else if (clear && entry && (entry.note || entry.extraMin)) {
      const [y, m, d] = key.split("-").map(Number);
      toastWithUndo(`Wyczyszczono ${format(new Date(y, m - 1, d), "d MMMM", { locale: pl })}`, () => setDayEntry(key, entry), {
        description: entry.note ? `Razem z notatką „${entry.note}”` : "Razem z odchyleniem od planu",
      });
    }
  }, [brush, activeHours, typesById, toastReplaced, setOpenDay, setAnnounce]);
}
