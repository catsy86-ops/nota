import { Select } from "@/components/ui/select";
import { NTH_OPTIONS, REPEAT_KIND_LABELS, WEEKDAY_ORDER, WEEKDAY_SHORT, changeRepeatKind, clampEvery, toggleWeekday, weekdaysOf, type RepeatKind, type RepeatRule } from "@/lib/reminderRepeat";
import { cn } from "@/lib/utils";

/** Rodzaje w liście wyboru powtarzania (stare cztery i nowe z 3.1). */
const REPEAT_KIND_OPTIONS: RepeatKind[] = ["none", "daily", "weekly", "monthly", "workdays", "biweekly", "yearly", "weekdays", "nthWeekday", "every", "afterDone"];

/** Lista rodzajów. Zmiana zachowuje wybrane dni i liczbę dni, a dzień terminu wypełnia pusty wybór. */
export function RepeatRuleSelect({ id, value, onChange, date, ariaLabel, className }: {
  id: string;
  value: RepeatRule;
  onChange: (rule: RepeatRule) => void;
  date?: Date;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <Select
      size="sm"
      id={id}
      value={value.kind}
      onChange={(e) => onChange(changeRepeatKind(e.target.value as RepeatKind, value, date))}
      aria-label={ariaLabel}
      className={className}
    >
      {REPEAT_KIND_OPTIONS.map((r) => (
        <option key={r} value={r}>{REPEAT_KIND_LABELS[r]}</option>
      ))}
    </Select>
  );
}

const FIELD = "h-9 rounded-control border border-input bg-background px-2 text-sm text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:h-11";

/** Dodatkowe pola rodzaju: dni tygodnia, który dzień miesiąca, liczba dni. */
export function RepeatRuleExtras({ id, value, onChange }: { id: string; value: RepeatRule; onChange: (rule: RepeatRule) => void }) {
  return (
    <>
      {value.kind === "weekdays" && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Dni tygodnia">
          {WEEKDAY_ORDER.map((d) => {
            const on = weekdaysOf(value).includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ kind: "weekdays", days: toggleWeekday(weekdaysOf(value), d) })}
                className={cn("rounded-full border px-2 py-0.5 text-xs coarse:min-h-11 coarse:min-w-11", on ? "border-primary bg-primary/15 text-primary-ink" : "border-border text-muted-foreground")}
              >
                {WEEKDAY_SHORT[d]}
              </button>
            );
          })}
        </div>
      )}
      {value.kind === "nthWeekday" && (
        <div className="flex items-center gap-2">
          <Select aria-label="Który w miesiącu" value={value.nth ?? 1} onChange={(e) => onChange({ ...value, nth: Number(e.target.value) })} size="sm">
            {NTH_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select aria-label="Dzień tygodnia" value={weekdaysOf(value)[0] ?? 1} onChange={(e) => onChange({ ...value, days: [Number(e.target.value)] })} size="sm">
            {WEEKDAY_ORDER.map((d) => <option key={d} value={d}>{WEEKDAY_SHORT[d]}</option>)}
          </Select>
          <span className="text-xs text-muted-foreground">miesiąca</span>
        </div>
      )}
      {(value.kind === "every" || value.kind === "afterDone") && (
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-every`} className="text-xs text-muted-foreground">Co ile dni:</label>
          <input
            id={`${id}-every`}
            type="number"
            inputMode="numeric"
            min={1}
            max={366}
            value={value.every ?? 2}
            onChange={(e) => onChange({ kind: value.kind, every: clampEvery(e.target.value) })}
            className={cn("w-20", FIELD)}
          />
        </div>
      )}
    </>
  );
}
