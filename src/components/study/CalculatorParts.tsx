import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** Części wspólne kalkulatorów każdej branży: wynik i pigułki „jedno z kilku”. */

export function Result({ label, value, unit, testId }: { label: string; value: string | null; unit: string; testId: string }) {
  return (
    <p className="flex items-baseline justify-between gap-3 rounded-field bg-muted/50 px-3 py-2" data-testid={testId}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="num-lg shrink-0 text-primary-ink">
        {value ?? "—"}{value !== null && <span className="ml-1 text-base font-normal text-muted-foreground">{unit}</span>}
      </span>
    </p>
  );
}

export function Chips<T extends string>({ label, options, value, onChange, className }: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} role="group" aria-label={label}>
      {options.map((o) => (
        // Wspólna pigułka, ciaśniejsza o 4 px, wybrana z tekstem w akcencie.
        <Button key={o.id} type="button" variant="chip" size="chip-md" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className="py-1 text-muted-foreground aria-pressed:text-primary-ink">
          {o.label}
        </Button>
      ))}
    </div>
  );
}
