import { useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { CheckMark } from "@/components/ui/check-mark";
import { collapseRowThen } from "@/lib/collapseRow";
import { SnoozeUntilDialog } from "@/components/SnoozeUntilDialog";
import type { Note } from "@/hooks/useNotes";
import { haptic } from "@/lib/haptics";
import { runDoneEffects } from "@/lib/reminderDoneEffects";
import { toastWithUndo } from "@/lib/undoToast";
import { setSnoozeChoice } from "@/lib/push/prefs";
import { doneReminderUpdate, reminderFields, endSeriesUpdate, snoozeMenuAt, snoozeReminderUpdate, snoozeToUpdate, type ReminderFields, type SnoozeKind } from "@/lib/reminderActions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/dayClock";

/**
 * Po odhaczeniu albo odłożeniu wiersz znika z listy, więc fokus nie może wrócić na początek strony.
 * Zwraca funkcję wywoływaną po zapisie: sąsiedni kafel w tej samej grupe, a gdy go nie ma — nagłówek sekcji.
 */
function focusAfterRemoval(el: HTMLElement): () => void {
  const wrap = el.closest<HTMLElement>("[data-note-id-wrap]");
  const neighbour = (wrap?.nextElementSibling ?? wrap?.previousElementSibling) as HTMLElement | null | undefined;
  const heading = el.closest("section")?.querySelector<HTMLElement>("h2") ?? null;
  return () => requestAnimationFrame(() => {
    const target = neighbour?.isConnected ? neighbour.querySelector<HTMLElement>("button") : null;
    if (target) { target.focus(); return; }
    if (heading) { heading.tabIndex = -1; heading.focus(); }
  });
}

/**
 * Notatka terminu zwrotu z Długów (etykieta `DEBT_NOTE_LABEL` z `lib/debts/model.ts`; starsze notatki bez
 * etykiety po tytule). Stała wpisana tu, żeby nie ciągnąć modelu Długów do paczki startowej.
 */

interface ReminderQuickActionsProps {
  note: Note;
  onUpdate: (id: string, patch: Partial<ReminderFields>) => void;
  /** Dodatkowe klasy układu, np. odstęp nad przyciskami. */
  className?: string;
}

/**
 * „Gotowe”, „Jutro rano”, „+1 h” przy terminie. Na wąskim kaflu zostają „Gotowe” i „…”, a schowane odłożenia przechodzą do menu, żeby przyciski nie szły w trzy rzędy. Ta sama logika na kaflu, w Dziś i w Kalendarzu
 * (`lib/reminderActions.ts`), z cofnięciem w toaście.
 */
export function ReminderQuickActions({ note, onUpdate, className }: ReminderQuickActionsProps) {
  const id = note.id;
  const [untilOpen, setUntilOpen] = useState(false);
  const [done, setDone] = useState(false);
  const now = useNow();
  // Menu jest poza kaflem (portal), więc nie zna jego szerokości: przy otwarciu sprawdzamy, czy przyciski są schowane.
  const hourRef = useRef<HTMLButtonElement>(null);
  const [buttonsHidden, setButtonsHidden] = useState(false);
  const menu: { kind: SnoozeKind; label: string }[] = [
    ...(buttonsHidden ? [{ kind: "inHour" as const, label: "Za godzinę" }, { kind: "tomorrow9" as const, label: "Jutro rano (9:00)" }] : []),
    ...snoozeMenuAt(now),
  ];

  return (
    <div className={cn("flex flex-wrap items-center gap-1 sm:gap-1.5 @max-3xs:gap-0.5", className)} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-disabled={done || undefined}
        onClick={(e) => {
          if (done) return;
          const prev = reminderFields(note);
          const focus = focusAfterRemoval(e.currentTarget);
          haptic("success");
          setDone(true);
          // 4.2: najpierw ptaszek i zwinięcie wiersza, potem zapis (od razu przy ograniczonym ruchu).
          collapseRowThen(e.currentTarget, () => {
            const { patch, message } = doneReminderUpdate(note, Date.now());
            onUpdate(id, patch);
            setDone(false);
            const undoEffects = runDoneEffects(note);
            toastWithUndo(message, () => { onUpdate(id, prev); undoEffects(); }, { id: `rem-done-${id}`, rows: [id] });
            focus();
          });
        }}
        className="group/check pressable inline-flex items-center gap-1 @max-3xs:gap-0.5 rounded-full bg-primary/10 px-2 sm:px-2.5 @max-3xs:px-1 py-1 coarse:min-h-11 text-2xs font-medium text-primary-ink hover:bg-primary/20"
      >
        <CheckMark checked={done} size="sm" /> Gotowe
      </button>
      <button
        type="button"
        onClick={() => {
          const prev = reminderFields(note);
          haptic("tap");
          const { patch, message } = snoozeReminderUpdate(note, "tomorrow9", Date.now());
          onUpdate(id, patch);
          // C5: ostatni wybór staje się przyciskiem „Odłóż” w powiadomieniach.
          setSnoozeChoice("tomorrow9");
          toastWithUndo(message, () => onUpdate(id, prev), { id: `rem-snooze-${id}`, rows: [id] });
        }}
        className="pressable @max-3xs:hidden inline-flex items-center gap-1 rounded-full bg-foreground/5 px-2 sm:px-2.5 py-1 coarse:min-h-11 coarse:min-w-11 justify-center text-2xs font-medium text-muted-foreground hover:text-foreground"
        aria-label="Jutro rano"
      >
        {/* Na telefonie samo „Jutro” — z „rano” oba przyciski nie mieściły się w wąskim kaflu i szły w pion. */}
        Jutro<span className="max-sm:hidden">{" "}rano</span>
      </button>
      <button
        ref={hourRef}
        type="button"
        onClick={() => {
          const prev = reminderFields(note);
          haptic("tap");
          const { patch, message } = snoozeReminderUpdate(note, "inHour", Date.now());
          onUpdate(id, patch);
          // C5: ostatni wybór staje się przyciskiem „Odłóż” w powiadomieniach.
          setSnoozeChoice("inHour");
          toastWithUndo(message, () => onUpdate(id, prev), { id: `rem-snooze-${id}`, rows: [id] });
        }}
        className="pressable @max-3xs:hidden inline-flex items-center rounded-full bg-foreground/5 px-2 sm:px-2.5 py-1 coarse:min-h-11 coarse:min-w-11 justify-center text-2xs font-medium text-muted-foreground hover:text-foreground"
        aria-label="+1 h — za godzinę"
      >
        +1 h
      </button>
      <DropdownMenu onOpenChange={(o) => { if (o && hourRef.current) setButtonsHidden(getComputedStyle(hourRef.current).display === "none"); }}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Więcej sposobów odłożenia"
            className="pressable inline-flex items-center rounded-full bg-foreground/5 px-2 sm:px-2.5 @max-3xs:px-1 py-1 min-h-6 min-w-6 coarse:min-h-11 coarse:min-w-11 coarse:@max-3xs:min-w-10 justify-center text-2xs font-medium text-muted-foreground hover:text-foreground"
          >
            <MoreHorizontal className="size-3.5" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {menu.map((o) => (
            <DropdownMenuItem
              key={o.kind}
              onSelect={() => {
                const prev = reminderFields(note);
                haptic("tap");
                const { patch, message } = snoozeReminderUpdate(note, o.kind as SnoozeKind, Date.now());
                onUpdate(id, patch);
                // C5: ostatni wybór staje się przyciskiem „Odłóż” w powiadomieniach.
                setSnoozeChoice(o.kind);
                toastWithUndo(message, () => onUpdate(id, prev), { id: `rem-snooze-${id}`, rows: [id] });
              }}
            >
              {o.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => setUntilOpen(true)}>Odłóż do…</DropdownMenuItem>
          {endSeriesUpdate(note) && (
            <DropdownMenuItem
              onSelect={() => {
                const prev = reminderFields(note);
                const { patch, message } = endSeriesUpdate(note)!;
                haptic("tap");
                onUpdate(id, patch);
                toastWithUndo(message, () => onUpdate(id, prev), { id: `rem-end-${id}`, rows: [id] });
              }}
            >
              Zakończ serię
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <SnoozeUntilDialog open={untilOpen} onOpenChange={setUntilOpen} onPick={(at) => {
        const prev = reminderFields(note);
        const { patch, message } = snoozeToUpdate(note, at, Date.now());
        haptic("tap");
        onUpdate(id, patch);
        toastWithUndo(message, () => onUpdate(id, prev), { id: `rem-snooze-${id}`, rows: [id] });
      }} />
    </div>
  );
}
