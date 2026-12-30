import { useEffect, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { Plus, Trash2 } from "lucide-react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { clockOf } from "@/lib/dayTimeline";
import { entryMinutesOn, formatDuration, holidayName, isWorkType, secondShiftKey, setDayEntry, shiftLabel, shiftsOverlap, type DayEntry, type ShiftType } from "@/lib/shifts";
import { toastWithUndo } from "@/lib/undoToast";
import { parseDayKey } from "@/lib/week";
import { ShiftFields } from "./ShiftFields";
import { suggestSecondType, useShiftDraft } from "./shiftDraft";

interface DayDialogProps {
  dayKey: string | null;
  entry: DayEntry | undefined;
  /** Druga zmiana tego dnia, jeśli jest. */
  second?: DayEntry;
  types: ShiftType[];
  onOpenChange: (open: boolean) => void;
}

/**
 * Szczegóły jednego dnia: rodzaj zmiany, odchylenie od planu i notatka, a pod nimi opcjonalna druga zmiana.
 * Formularz startuje od wpisu z chwili otwarcia (`key` = dzień) — zmiana
 * z innej karty nie nadpisuje tego, co ktoś akurat pisze.
 */
export function DayDialog({ dayKey, entry, second, types, onOpenChange }: DayDialogProps) {
  if (!dayKey) return null;
  // Okno zostaje, gdy zmienia się dzień (np. skok z palety): remontuje się tylko treść
  // i wjeżdża miękko, zamiast zamykać i otwierać cały dialog z overlayem.
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-w-sm">
        <DayForm key={dayKey} dayKey={dayKey} entry={entry} second={second} types={types} onOpenChange={onOpenChange} />
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function DayForm({ dayKey, entry, second, types, onOpenChange }: DayDialogProps & { dayKey: string }) {
  const first = useShiftDraft(entry, dayKey, types);
  const other = useShiftDraft(second, dayKey, types);
  // Zamknięta sekcja nie dotyka zapisu: druga zmiana, która przyszła w tym czasie z innego urządzenia, zostaje.
  const [open, setOpen] = useState(second !== undefined);
  const section = useRef<HTMLElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (open) section.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    // Bez przycisku „Dodaj drugą zmianę” (pierwsza to „Wolne”) fokus idzie na wybraną zmianę.
    else (addButton.current ?? document.querySelector<HTMLElement>('[role="dialog"] [role="radio"][aria-checked="true"]'))?.focus();
  }, [open]);

  const date = parseDayKey(dayKey);
  const holiday = holidayName(dayKey);
  const hoursInvalid = first.hoursInvalid || (open && other.hoursInvalid);
  const bothWork = open && first.isWork && other.isWork;
  const overlap = bothWork && !hoursInvalid ? shiftsOverlap({ ...first.type!, extraMin: first.extra }, { ...other.type!, extraMin: other.extra }) : null;

  function addSecond() {
    other.restart(suggestSecondType(types, first.type)?.id ?? null);
    moveFocus.current = true;
    setOpen(true);
  }

  /** Zapisana druga zmiana znika od razu, z „Cofnij”; pola zostają, więc po cofnięciu widać je z powrotem. */
  function removeSecond() {
    moveFocus.current = true;
    setOpen(false);
    if (!second) return;
    setDayEntry(secondShiftKey(dayKey), null);
    toastWithUndo(`Usunięto drugą zmianę${other.type ? `: ${shiftLabel(other.type)}` : ""}`, () => {
      setDayEntry(secondShiftKey(dayKey), second);
      setOpen(true);
    });
  }

  function save() {
    if (hoursInvalid) return;
    if (open) setDayEntry(dayKey, first.build(), other.build());
    else setDayEntry(dayKey, first.build());
    haptic("success");
    onOpenChange(false);
  }

  return (
    <>
        <DialogHeader className="soft-swap">
          <DialogTitle className="first-letter:uppercase">{format(date, "EEEE, d MMMM", { locale: pl })}</DialogTitle>
          {holiday && <DialogDescription className="text-destructive-ink">{holiday} — dzień ustawowo wolny</DialogDescription>}
        </DialogHeader>
        <form className="space-y-4 soft-swap" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <ShiftFields draft={first} id="day" dayKey={dayKey} types={types} />

          {!open && first.typeId && types.some(isWorkType) && (
            <Button ref={addButton} type="button" variant="outline" onClick={addSecond} className="w-full coarse:h-11">
              <Plus className="mr-1.5 size-4" aria-hidden />Dodaj drugą zmianę
            </Button>
          )}
          {open && (
            <section ref={section} aria-label="Druga zmiana" className="space-y-4 border-t border-border/60 pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-semibold">Druga zmiana</h3>
                <Button type="button" variant="ghost" size="sm" onClick={removeSecond} className="coarse:h-11">
                  <Trash2 className="mr-1.5 size-4" aria-hidden />Usuń drugą zmianę
                </Button>
              </div>
              <ShiftFields draft={other} id="day2" dayKey={dayKey} types={types} second />
              <div role="status" className="space-y-1.5">
                {overlap && (
                  <p className="text-sm text-destructive-ink">
                    Zmiany nakładają się w godzinach {clockOf(overlap.from)}–{clockOf(overlap.to)}. Ten czas liczy się w sumie dwa razy.
                  </p>
                )}
                {bothWork && (
                  <p className="ui-hint">
                    Razem tego dnia: <span className="font-semibold text-foreground">{formatDuration(entryMinutesOn(first.type!, { extraMin: first.extra }, dayKey) + entryMinutesOn(other.type!, { extraMin: other.extra }, dayKey))}</span>
                  </p>
                )}
              </div>
            </section>
          )}

          <ResponsiveDialogFooter>
            <Button type="submit" disabled={hoursInvalid}>Zapisz dzień</Button>
          </ResponsiveDialogFooter>
        </form>
    </>
  );
}
