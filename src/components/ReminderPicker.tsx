import { forwardRef, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type HTMLAttributes, type MouseEvent, type ReactNode, type Ref } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { Bell, BellRing, Repeat } from "lucide-react";
import { formatReminderShort } from "@/lib/reminderTime";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import type { ReminderRepeat } from "@/lib/reminderRepeat";
import { useReminderPassed } from "@/hooks/useReminderPassed";
import { endSuffix } from "@/lib/reminderDuration";
import { leadShort, leadTag } from "@/lib/reminderLead";
import type { ReminderFields, ReminderPanelProps } from "@/components/ReminderPickerPanel";
import { loadReminderPanel, readyReminderPanel } from "@/components/reminderPanelLoader";

// Treść okna poza paczką startową: pobierana w bezczynności po starcie (`IdleWarmup`), najpóźniej przy otwarciu.
const LazyPanel = lazyPart(() => loadReminderPanel().then((m) => ({ default: m.ReminderPickerPanel })));

interface ReminderPickerProps extends ReminderFields {
  /** Własny przycisk otwierający (np. w pasku nowej notatki); domyślnie ikona dzwonka z kafla. */
  trigger?: ReactNode;
  /** Każda zmiana (np. z akcji „Przypomnienie” w kompozytorze) otwiera okno; pierwsze renderowanie nie otwiera. */
  openSignal?: number;
}

interface ReminderBadgeProps {
  reminder: number | null;
  reminderRepeat?: ReminderRepeat;
  reminderAllDay?: boolean;
  /** Alert „Wcześniej” (minuty przed terminem) — krótki dopisek na znaczniku (B2.4). */
  reminderLead?: number;
  /** Czas trwania (`durationOf`): znacznik pokazuje też godzinę końca. */
  duration?: number;
  interactive?: boolean;
}

/**
 * Powłoka pickera (F2.1): na telefonie dolny arkusz, na komputerze dotychczasowy Popover.
 * Treść jest ta sama; zmienia się tylko kontener i to, jak się otwiera.
 */
function ReminderSurface({ open, onOpenChange, trigger, children }: { open: boolean; onOpenChange: (next: boolean) => void; trigger: ReactNode; children: ReactNode }) {
  const mobile = useMediaQuery("(max-width: 639px)");
  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" snap data-reminder-sheet className="max-h-dialog overflow-y-auto rounded-t-3xl border-t border-border/60 px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-5 space-y-3" onClick={(e) => e.stopPropagation()}>
          <SheetHeader className="sr-only"><SheetTitle className="sheet-title-serif text-2xl">Przypomnienie</SheetTitle></SheetHeader>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-auto max-w-74 max-h-(--radix-popover-content-available-height) overflow-y-auto p-3 space-y-3" align="start" onClick={(e) => e.stopPropagation()}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function ReminderPicker({ trigger, openSignal, ...fields }: ReminderPickerProps) {
  const { reminder } = fields;
  const [open, setOpen] = useState(false);
  // Nowy klucz przy każdym otwarciu: treść startuje od bieżącej notatki także wtedy, gdy poprzednia jeszcze znika.
  // Komponent wybrany raz na otwarcie: podmiana w trakcie zgubiłaby wpisany termin.
  const [session, setSession] = useState<{ id: number; Panel: ComponentType<ReminderPanelProps> }>({ id: 0, Panel: LazyPanel });
  const openChange = useCallback((next: boolean) => {
    if (next) setSession((s) => ({ id: s.id + 1, Panel: readyReminderPanel() ?? LazyPanel }));
    setOpen(next);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  // 2.5: sygnał z zewnątrz (akcja „Przypomnienie” w kompozytorze) otwiera okno. Pierwsze renderowanie pomijamy.
  // Picker może zamontować się już po zwiększeniu sygnału, więc startujemy od „nieznany”, a nie od bieżącej wartości.
  const seenSignal = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!openSignal || openSignal === seenSignal.current) return;
    seenSignal.current = openSignal;
    openChange(true);
  }, [openSignal, openChange]);

  return (
    <ReminderSurface open={open} onOpenChange={openChange} trigger={trigger ?? (
          <button
            aria-label="Przypomnienie"
            className={cn(
              "card-action",
              reminder ? "text-primary-ink" : "text-muted-foreground"
            )}
            title="Przypomnienie"
          >
            <Bell className={cn("size-4", reminder && "fill-current")} />
          </button>
        )}>
      <Suspense fallback={<div className="h-96 w-64 max-w-full" aria-busy="true" />}>
        <session.Panel key={session.id} {...fields} onClose={close} />
      </Suspense>
    </ReminderSurface>
  );
}

/**
 * Odznaka terminu na kaflu. `interactive`: to przycisk, który otwiera `ReminderPicker` przez `trigger`
 * (edycja godziny z karty bez menu); bez tego zwykły `div` jak dotąd.
 */
export const ReminderBadge = forwardRef<HTMLElement, ReminderBadgeProps & HTMLAttributes<HTMLElement>>(function ReminderBadge(
  { reminder, reminderRepeat, reminderLead, duration, interactive = false, onClick, ...rest },
  ref,
) {
  // Klik w odznakę na kaflu nie może otwierać notatki w edytorze (przycisk żyje w kaflu, który ma własny klik).
  const handleClick = (e: MouseEvent<HTMLElement>) => { e.stopPropagation(); onClick?.(e); };
  const passed = useReminderPassed(reminder ?? 0);
  if (!reminder) return null;
  const className = cn(
    "stamp-tag text-xs mt-2 w-fit",
    passed ? "text-destructive-ink" : "text-primary-ink",
    interactive && "pressable coarse:min-h-11",
  );
  const content = (
    <>
      {passed ? <BellRing className="size-2.5" aria-hidden /> : <Bell className="size-2.5" aria-hidden />}
      {passed && <span className="sr-only">Zaległe: </span>}
      <span className="font-mono tabular-nums">{formatReminderShort(reminder)}{endSuffix(reminder, duration)}</span>
      {reminderRepeat && reminderRepeat !== "none" && <Repeat className="size-2.5" />}
      {/* B2.4: alert „Wcześniej” widoczny na znaczniku, nie tylko w oknie terminu. */}
      {reminderLead !== undefined && !passed && <span className="font-mono tabular-nums opacity-80" title={`Sygnał ${leadShort(reminderLead)}`}><span aria-hidden>{leadTag(reminderLead)}</span><span className="sr-only">, sygnał {leadShort(reminderLead)}</span></span>}
    </>
  );
  if (interactive) {
    return (
      <button type="button" ref={ref as Ref<HTMLButtonElement>} className={className} title="Zmień przypomnienie" onClick={handleClick} {...rest}>
        {content}
      </button>
    );
  }
  return (
    <div ref={ref as Ref<HTMLDivElement>} className={className} {...rest}>
      {content}
    </div>
  );
});
