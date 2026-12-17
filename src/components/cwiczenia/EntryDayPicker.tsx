import { useState } from "react";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ENTRY_DAYS_BACK } from "@/lib/entryDay";

/**
 * Dzień wpisu (posiłek, trening): „Dziś”, „Wczoraj” albo „Inny dzień” z datą do 60 dni wstecz (B2.11 planu końcowego;
 * wcześniej tylko dziś i wczoraj). `value` — klucz dnia `RRRR-MM-DD` albo `undefined` (dziś).
 */
export function EntryDayPicker({ label, value, onChange }: { label: string; value: string | undefined; onChange: (day: string | undefined) => void }) {
  const today = localDayKey();
  const yesterday = addDaysToKey(today, -1);
  const [other, setOther] = useState(false);
  const mode = value === undefined || value === today ? (other ? "other" : "today") : value === yesterday && !other ? "yesterday" : "other";
  const chip = (on: boolean) => cn("pressable rounded-full font-normal", on ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground");
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <Button type="button" variant="outline" size="chip" aria-pressed={mode === "today"} onClick={() => { setOther(false); onChange(undefined); }} className={chip(mode === "today")}>Dziś</Button>
      <Button type="button" variant="outline" size="chip" aria-pressed={mode === "yesterday"} onClick={() => { setOther(false); onChange(yesterday); }} className={chip(mode === "yesterday")}>Wczoraj</Button>
      <Button type="button" variant="outline" size="chip" aria-pressed={mode === "other"} onClick={() => { setOther(true); onChange(value && value !== today ? value : addDaysToKey(today, -2)); }} className={chip(mode === "other")}>Inny dzień</Button>
      {mode === "other" && (
        <input type="date" aria-label={`${label}: data`} value={value ?? today} min={addDaysToKey(today, -ENTRY_DAYS_BACK)} max={today}
          onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= today) onChange(v === today ? undefined : v); }}
          className="rounded-control border border-border bg-background px-2 py-1 text-xs text-foreground coarse:h-11" />
      )}
    </div>
  );
}
