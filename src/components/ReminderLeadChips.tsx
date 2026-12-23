import { Button } from "@/components/ui/button";
import { LEAD_OPTIONS } from "@/lib/reminderLead";

/** T 3.2: drugi sygnał przed terminem; termin dalej dzwoni o swojej porze. Wspólne dla pickera i okna „Nowy termin” (T1). */
export function ReminderLeadChips({ value, onChange }: { value: number | undefined; onChange: (min: number | undefined) => void }) {
  return (
    <div role="group" aria-label="Przypomnij wcześniej" className="flex flex-wrap items-center gap-1.5">
      <span aria-hidden className="text-xs text-muted-foreground">Wcześniej:</span>
      <Button type="button" variant="chip" size="chip" aria-pressed={value === undefined} onClick={() => onChange(undefined)}>Nie</Button>
      {LEAD_OPTIONS.map((o) => (
        <Button key={o.min} type="button" variant="chip" size="chip" aria-pressed={value === o.min} onClick={() => onChange(o.min)}>
          {o.label}
        </Button>
      ))}
    </div>
  );
}
