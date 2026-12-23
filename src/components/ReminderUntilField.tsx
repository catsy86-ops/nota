import { X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { dayInputValue } from "@/lib/reminderTime";
import { cn } from "@/lib/utils";

interface ReminderUntilFieldProps {
  id: string;
  /** „RRRR-MM-DD” albo pusty = seria bez końca. */
  value: string;
  onChange: (value: string) => void;
  /** Pierwszy termin serii — najwcześniejszy możliwy koniec. */
  first: number | null;
  /** Koniec przed pierwszym terminem: seria nie miałaby żadnego wystąpienia, więc zapis jest zablokowany. */
  tooEarly: boolean;
}

/** „Do kiedy” dla serii (T1): wspólne pole okna terminu w Kalendarzu i `ReminderPicker`. */
export function ReminderUntilField({ id, value, onChange, first, tooEarly }: ReminderUntilFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <label htmlFor={id}>Do kiedy:</label>
        <input
          id={id}
          type="date"
          value={value}
          min={first !== null ? dayInputValue(first) : undefined}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={`${id}-hint`}
          className="max-sm:h-11 coarse:min-h-11 text-xs bg-muted/60 border border-border rounded-field px-2 py-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring text-foreground"
        />
        {value && (
          <IconButton size="sm" onClick={() => onChange("")} aria-label="Bez końca serii">
            <X className="size-3.5" />
          </IconButton>
        )}
      </div>
      <p id={`${id}-hint`} aria-live="polite" className={cn("text-2xs", tooEarly ? "text-destructive-ink" : "text-muted-foreground")}>
        {tooEarly ? "Koniec serii musi być po pierwszym terminie." : value ? "Ostatni termin serii najpóźniej tego dnia." : "Puste pole — seria bez końca."}
      </p>
    </div>
  );
}
