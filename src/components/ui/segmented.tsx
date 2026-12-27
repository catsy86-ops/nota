import type { LucideIcon } from "lucide-react";
import { useSlidingPill } from "@/components/ui/sliding-pill";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /** Bez ikony pozycja to sam tekst (krótkie wartości, np. „5 min”). */
  Icon?: LucideIcon;
}

interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  /** `null` = żadna pozycja nie jest teraz wybrana (np. zasłania je inny panel). */
  value: T | null;
  onChange: (v: T) => void;
  disabled?: boolean;
  /** Nazwa grupy dla czytnika ekranu. */
  label: string;
  className?: string;
}

/**
 * Przełącznik kilku opcji z jedną podświetloną (`ToggleGroup`: strzałki, jeden Tab): tło aktywnej pozycji przesuwa się
 * zamiast przeskakiwać — ten sam wzór co zakładki (`useSlidingPill` i `.pill-item`, 3.3). Wygląd jak `ToggleGroup` (W-1).
 */
export function Segmented<T extends string>({ options, value, onChange, disabled, label, className }: SegmentedProps<T>) {
  const track = useSlidingPill<HTMLDivElement>();
  return (
    <ToggleGroup
      ref={track}
      variant="plain"
      aria-label={label}
      value={value ?? ""}
      onValueChange={(v) => onChange(v as T)}
      disabled={disabled}
      className={cn("pill-track grid gap-1 rounded-card bg-muted/60 p-1", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(({ value: v, label: l, Icon }) => (
        <ToggleGroupItem
          key={v}
          value={v}
          className={cn(
            "pill-item [--pill-inset:0px] flex flex-col coarse:min-h-11 items-center justify-center gap-1 rounded-field py-2.5 text-xs font-semibold",
            "text-muted-foreground hover:text-foreground data-[state=on]:text-primary-ink",
          )}
        >
          {Icon && <Icon className="size-4" aria-hidden />}
          <span>{l}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
