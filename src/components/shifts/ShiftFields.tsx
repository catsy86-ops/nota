import { Minus, Plus } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { entryMinutesOn, formatDuration, isWorkType, shiftInk, type ShiftType } from "@/lib/shifts";
import { cn } from "@/lib/utils";
import { TimeStepper } from "./TimeStepper";
import { HM, type ShiftDraft } from "./shiftDraft";

const STEP = 15;

/** Pola jednej zmiany w oknie dnia. `second` = druga zmiana: tylko rodzaje pracy, bez „Wolne” (usuwa ją osobny przycisk). */
export function ShiftFields({ draft, id, dayKey, types, second = false }: { draft: ShiftDraft; id: string; dayKey: string; types: ShiftType[]; second?: boolean }) {
  const { typeId, extra, note, offSchedule, inLieu, timeOffOn, timeOffRate, custom, base, stored, type, askOffSchedule, askInLieu, askTimeOff, hoursInvalid, customCrosses, customLong, patch, editHours, pickType } = draft;
  const choices: (ShiftType | null)[] = second ? types.filter((t) => isWorkType(t) || t.id === typeId) : [null, ...types];

  /** Strzałki przesuwają wybór po rodzajach (jeden przystanek tabulatora na grupę, jak w ARIA radiogroup). */
  function onTypeKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const ids = choices.map((t) => t?.id ?? null);
    const at = (Math.max(0, ids.indexOf(typeId)) + step + ids.length) % ids.length;
    pickType(ids[at]);
    e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-type-radio]")[at]?.focus();
  }

  return (
    <>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium mb-2">{second ? "Rodzaj" : "Zmiana"}</legend>
        <div role="radiogroup" aria-label={second ? "Rodzaj drugiej zmiany" : "Zmiana"} className="flex flex-wrap gap-2" onKeyDown={onTypeKey}>
          {choices.map((t) => {
            const typeKey = t?.id ?? null;
            const active = typeId === typeKey;
            return (
              <button key={typeKey ?? "free"} type="button" role="radio" aria-checked={active} data-type-radio
                tabIndex={active ? 0 : -1} onClick={() => pickType(typeKey)}
                className={cn("pressable h-10 coarse:h-11 px-3 rounded-card border text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-transparent" : "border-border/60 bg-card/50 hover:bg-muted",
                  active && !t && "bg-foreground text-background")}
                style={active && t ? { backgroundColor: t.color, color: shiftInk(t.color) } : undefined}>
                {t?.name ?? "Wolne"}
              </button>
            );
          })}
        </div>
      </fieldset>

      {type && isWorkType(type) && (
        <div className="space-y-1.5">
          <Label id={`${id}-extra-label`}>Dłużej / krócej niż w planie</Label>
          <div className="flex items-center gap-2" role="group" aria-labelledby={`${id}-extra-label`}>
            <Button type="button" variant="outline" size="icon" aria-label={`Odejmij ${STEP} minut`} onClick={() => patch({ extra: extra - STEP })}>
              <Minus className="size-4" />
            </Button>
            <output aria-live="polite" className={cn("flex-1 text-center font-semibold tabular-nums", extra > 0 && "text-primary-ink", extra < 0 && "text-muted-foreground")}>
              {extra === 0 ? "zgodnie z planem" : `${extra > 0 ? "+" : ""}${formatDuration(extra)}`}
            </output>
            <Button type="button" variant="outline" size="icon" aria-label={`Dodaj ${STEP} minut`} onClick={() => patch({ extra: extra + STEP })}>
              <Plus className="size-4" />
            </Button>
          </div>
          <p className="ui-hint">
            {second ? "Czas tej zmiany:" : "Czas tego dnia:"} <span className="font-semibold text-foreground">{formatDuration(entryMinutesOn(type, { extraMin: extra }, dayKey))}</span>
          </p>
        </div>
      )}

      {type && stored && isWorkType(type) && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium mb-1.5">{second ? "Godziny drugiej zmiany" : "Godziny tego dnia"}</legend>
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-x-2 gap-y-2">
            <TimeStepper id={`${id}-start`} label="Od" value={custom?.start ?? stored.start}
              invalid={!!custom && (!HM.test(custom.start) || custom.end === custom.start)} onChange={(v) => editHours({ start: v })} />
            <TimeStepper id={`${id}-end`} label="Do" value={custom?.end ?? stored.end}
              invalid={!!custom && (!HM.test(custom.end) || custom.end === custom.start)} onChange={(v) => editHours({ end: v })} />
            <div className="space-y-1 col-span-full">
              <Label htmlFor={`${id}-break`} className="text-xs text-muted-foreground">Przerwa (min)</Label>
              <Input id={`${id}-break`} type="number" min={0} step={5} inputMode="numeric" value={custom?.breakMin ?? String(stored.breakMin)}
                aria-invalid={!!custom && custom.breakMin === ""} onChange={(e) => editHours({ breakMin: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 min-h-8">
            <p className="ui-hint">
              {custom
                ? hoursInvalid ? (custom?.start === custom?.end ? "Początek i koniec muszą się różnić." : "Uzupełnij godziny.") : `Ręcznie wpisane — zamiast ${base?.start}–${base?.end}.`
                : `Wg zmiany „${base?.name}”.`}
            </p>
            {custom && (
              <Button type="button" variant="ghost" size="sm" onClick={() => patch({ custom: null })}>Przywróć godziny zmiany</Button>
            )}
          </div>
          {customCrosses && <p className="text-sm text-foreground">Koniec następnego dnia (+1 dzień).</p>}
          {customLong && <p className="text-sm text-destructive-ink">Zmiana dłuższa niż 16 h — sprawdź godziny (koniec mógł być wpisany tego samego dnia zamiast następnego).</p>}
        </fieldset>
      )}

      {askOffSchedule && (
        <div className="flex gap-2.5">
          <Checkbox id={`${id}-off-schedule`} checked={offSchedule} onCheckedChange={(v) => patch({ offSchedule: v === true })}
            aria-describedby={`${id}-off-schedule-hint`} className="mt-0.5" />
          <div className="space-y-0.5">
            <Label htmlFor={`${id}-off-schedule`}>Poza grafikiem</Label>
            <p id={`${id}-off-schedule-hint`} className="ui-hint">
              Ten dzień miał być wolny. Nadgodziny w niedzielę lub święto wolne wg grafiku mają dodatek 100%, w zaplanowane — 50%.
            </p>
          </div>
        </div>
      )}

      {askTimeOff && (
        <div className="space-y-2">
          <div className="flex gap-2.5">
            <Checkbox id={`${id}-time-off`} checked={timeOffOn} onCheckedChange={(v) => patch({ timeOffOn: v === true })}
              aria-describedby={`${id}-time-off-hint`} className="mt-0.5" />
            <div className="space-y-0.5">
              <Label htmlFor={`${id}-time-off`}>Odbiór nadgodzin</Label>
              <p id={`${id}-time-off-hint`} className="ui-hint">
                Ta nieobecność odbiera nadgodziny. Saldo w Grafiku liczy godziny zmiany tego dnia.
              </p>
            </div>
          </div>
          {timeOffOn && (
            <label className="flex items-center gap-2 text-sm ml-7">
              <span className="text-muted-foreground">Przelicznik</span>
              <Select value={timeOffRate} onChange={(e) => patch({ timeOffRate: Number(e.target.value) as 1 | 1.5 })}
                size="sm">
                <option value={1}>1:1 (na wniosek pracownika)</option>
                <option value={1.5}>1:1,5 (z inicjatywy pracodawcy)</option>
              </Select>
            </label>
          )}
        </div>
      )}

      {askInLieu && (
        <div className="flex gap-2.5">
          <Checkbox id={`${id}-in-lieu`} checked={inLieu} onCheckedChange={(v) => patch({ inLieu: v === true })}
            aria-describedby={`${id}-in-lieu-hint`} className="mt-0.5" />
          <div className="space-y-0.5">
            <Label htmlFor={`${id}-in-lieu`}>W dzień wolny za niedzielę lub święto</Label>
            <p id={`${id}-in-lieu-hint`} className="ui-hint">
              Ten dzień był wolny w zamian za pracę w niedzielę lub święto. Nadgodziny w taki dzień mają dodatek 100%.
            </p>
          </div>
        </div>
      )}

      <Field label={second ? "Notatka do drugiej zmiany" : "Notatka"}>
        {(c) => <textarea {...c} value={note} onChange={(e) => patch({ note: e.target.value })} rows={2} placeholder="np. zastępstwo za Kasię"
          className="w-full rounded-control border border-input bg-background px-3 py-2 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring resize-none" />}
      </Field>
    </>
  );
}
