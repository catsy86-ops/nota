import { Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Segmented } from "@/components/ui/segmented";
import { formatMeasure, measure, type MeasureResult } from "@/lib/plans/measure";
import type { MeasureShape, PlanMark } from "@/lib/plans/model";
import { planHeading, planSection } from "./planUi";

const SHAPE_LABEL: Record<MeasureShape, string> = { length: "Odcinek", path: "Ścieżka", area: "Pole", angle: "Kąt" };
const SHAPES: { value: MeasureShape; label: string }[] = (["length", "path", "area", "angle"] as const).map((value) => ({ value, label: SHAPE_LABEL[value] }));
const HINT: Record<MeasureShape, string> = {
  length: "Stuknij dwa końce odcinka.",
  path: "Stuknij kolejne punkty — długość to suma odcinków.",
  area: "Stuknij narożniki — pole i obwód zamykają się do pierwszego punktu.",
  angle: "Stuknij punkt na jednym ramieniu, wierzchołek i punkt na drugim ramieniu.",
};

/**
 * Narzędzie „Pomiar” (plan końcowy P4): rodzaj pomiaru, wynik na żywo, przyciąganie, „Zapisz pomiar” i lista zapisanych
 * pomiarów z usuwaniem. Bez skali wynik jest w pikselach z dopiskiem „bez skali”.
 */
export function MeasureSection({ shape, onShape, points, result, ready, mpp, snapOn, onSnap, onUndoPoint, onSave, onClear, saved, onRemove }: {
  shape: MeasureShape;
  onShape: (s: MeasureShape) => void;
  points: number;
  result: MeasureResult;
  ready: boolean;
  mpp: number | null;
  snapOn: boolean;
  onSnap: (on: boolean) => void;
  onUndoPoint: () => void;
  onSave: () => void;
  onClear: () => void;
  saved: readonly PlanMark[];
  onRemove: (id: string) => void;
}) {
  return (
    <section className={planSection} aria-label="Pomiar" data-testid="plan-measure">
      <h3 className={planHeading}>Pomiar</h3>
      <Segmented label="Rodzaj pomiaru" options={SHAPES} value={shape} onChange={onShape} />
      <p className="text-sm text-muted-foreground">{HINT[shape]}</p>
      <p className="min-h-7 font-mono text-lg tabular-nums" aria-live="polite" data-testid="plan-measure-result">
        {ready ? formatMeasure(shape, result, mpp) : points > 0 ? `Punkty: ${points}` : "—"}
      </p>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={snapOn} onCheckedChange={(v) => onSnap(v === true)} />
        Przyciągaj do rysunku (końce, środki, przecięcia, co 15°)
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={onUndoPoint} disabled={points === 0} className="pressable coarse:h-11">Cofnij punkt</Button>
        <Button type="button" onClick={onSave} disabled={!ready} className="pressable coarse:h-11">Zapisz pomiar</Button>
      </div>
      {points > 0 && <Button type="button" variant="ghost" onClick={onClear} className="pressable w-full coarse:h-11">Wyczyść</Button>}
      <p className="ui-hint coarse:hidden">Klawiatura: spacja dodaje punkt w celowniku, Backspace cofa, Enter zapisuje. Na telefonie przytrzymaj palec — lupa pokaże miejsce.</p>
      {saved.length > 0 && (
        <div className="space-y-1 pt-1">
          <h4 className="text-xs font-semibold text-muted-foreground">Zapisane pomiary</h4>
          <ul className="space-y-0.5" data-testid="plan-measure-saved">
            {saved.map((m) => (
              <li key={m.id} className="flex items-center gap-2 text-sm">
                <span className="w-16 shrink-0 text-muted-foreground">{SHAPE_LABEL[m.shape ?? "length"]}</span>
                <span className="min-w-0 flex-1 truncate font-mono tabular-nums">{formatMeasure(m.shape ?? "length", measure(m.shape ?? "length", m.pts), mpp)}</span>
                <Button type="button" variant="ghost" size="icon" onClick={() => onRemove(m.id)} className="size-9 shrink-0 text-muted-foreground hover:text-destructive-ink coarse:size-11" aria-label={`Usuń pomiar: ${SHAPE_LABEL[m.shape ?? "length"]}`}>
                  <Trash className="size-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
