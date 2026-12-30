import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DURATION_OPTIONS, durationLabel } from "@/lib/reminderDuration";

const DAY_MIN = 24 * 60;
const minutesOf = (clock: string) => {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
};
const clockOf = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * „Trwa”: czas trwania terminu, wspólne dla okna „Nowy termin” i wyboru terminu na karcie. Rodzic pokazuje je tylko przy
 * terminie z godziną. „Do godziny…” zamienia listę na godzinę końca; wcześniejsza niż początek to następny dzień.
 */
export function ReminderDurationField({ id, start, value, onChange }: {
  id: string;
  /** Godzina początku „10:00”. */
  start: string;
  value: number | undefined;
  onChange: (min: number | undefined) => void;
}) {
  const [picked, setPicked] = useState(false);
  // Tekst pola końca w trakcie wpisywania: stan pośredni (np. 10:00 na drodze do 10:30) nie może cofać tego, co widać.
  const [endText, setEndText] = useState<string | null>(null);
  const custom = value !== undefined && (picked || !(DURATION_OPTIONS as readonly number[]).includes(value));
  const from = minutesOf(start);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <label htmlFor={id}>Trwa</label>
      <Select
        size="sm"
        id={id}
        value={custom ? "custom" : value ?? ""}
        onChange={(e) => {
          const v = e.target.value;
          setPicked(v === "custom");
          onChange(v === "custom" ? value ?? 60 : v ? Number(v) : undefined);
        }}
      >
        <option value="">Nie podano</option>
        {DURATION_OPTIONS.map((min) => <option key={min} value={min}>{durationLabel(min)}</option>)}
        <option value="custom">Do godziny…</option>
      </Select>
      {custom && (
        <>
          <Input
            type="time"
            aria-label="Godzina końca"
            aria-describedby={`${id}-length`}
            value={endText ?? clockOf(from + value)}
            onBlur={() => setEndText(null)}
            onChange={(e) => {
              setEndText(e.target.value);
              setPicked(true);
              if (!e.target.value) return;
              const min = (minutesOf(e.target.value) - from + DAY_MIN) % DAY_MIN;
              if (min > 0) onChange(min);
            }}
            className="h-9 w-auto text-foreground coarse:h-11"
          />
          <span id={`${id}-length`}>{durationLabel(value)}{from + value >= DAY_MIN ? ", do następnego dnia" : ""}</span>
        </>
      )}
    </div>
  );
}
