import { toast } from "@/lib/notify";
import { formatDuration, secondShiftKey, setDayEntry, type ShiftOccurrence } from "@/lib/shifts";
import { toastWithUndo } from "@/lib/undoToast";
import { haptic } from "@/lib/haptics";

/**
 * „Koniec zmiany teraz”: odchylenie od planu = różnica między teraz a planowanym końcem. Wspólne dla karty
 * „Teraz” w Grafiku i karty zmiany w Dziś (Dziś 2.1), żeby obie zapisywały koniec tak samo.
 */
/** Odchylenie od planu, które da się uznać za „skończyłem teraz”: od 2 h wcześniej do 4 h później, tyle samo co przycisk w Grafiku.
 * Później „teraz” to już nie koniec pracy, tylko chwila stuknięcia (powiadomienie z wieczora otwarte rano dopisywało noc nadgodzin). */
const FINISH_EXTRA_MIN = -120;
const FINISH_EXTRA_MAX = 4 * 60;

export function finishShiftNow(occ: ShiftOccurrence): void {
  const plannedEnd = occ.end.getTime() - (occ.entry.extraMin ?? 0) * 60_000;
  const extra = Math.round((Date.now() - plannedEnd) / 60_000);
  if (extra < FINISH_EXTRA_MIN || extra > FINISH_EXTRA_MAX) { toast("Tej zmiany nie da się tak zakończyć — popraw godzinę w Grafiku"); return; }
  if (extra === (occ.entry.extraMin ?? 0)) { toast("Zmiana już ma taki koniec"); return; }
  const before = occ.entry;
  const entryKey = occ.second ? secondShiftKey(occ.dayKey) : occ.dayKey;
  const { extraMin: _drop, ...rest } = before;
  setDayEntry(entryKey, extra === 0 ? rest : { ...rest, extraMin: extra });
  const label = extra === 0 ? "zgodnie z planem" : `${extra > 0 ? "+" : "−"}${formatDuration(Math.abs(extra))} względem planu`;
  toastWithUndo(`Zakończono zmianę: ${label}`, () => setDayEntry(entryKey, before));
  haptic("success");
}
