import { useState } from "react";
import { Button } from "@/components/ui/button";
import { localDayKey } from "@/lib/dayDone";
import { weightSeries, type WeightRange } from "@/lib/weight/chart";
import type { WeightEntry } from "@/lib/weight/model";
import { pluralPl } from "@/lib/plural";

const W = 320;
const H = 120;

/**
 * Wykres masy ciała (plan Ćwiczeń D2): linia z punktami w oknie 30 albo 90 dni. Rysunek SVG bez
 * Recharts (mały, bez ładowania paczki). Oś X od dnia, Y z zapasem 0,5 kg. Podsumowanie liczbowe
 * jest w `aria-label`, a lista ważeń pod wykresem to jednocześnie tabela dla czytnika.
 */
export function WeightChart({ entries, unit = "kg", label = "Masa ciała", noun = ["ważenie", "ważenia", "ważeń"], empty = "Brak ważeń", ranges = [30, 90] }: {
  entries: WeightEntry[];
  /** C3.4: ten sam wykres dla obwodów (cm) — jednostka, nazwa serii i rzeczownik do opisu dla czytnika. */
  unit?: string;
  label?: string;
  /** Odmiana rzeczownika (1, 2–4, 5+) — „1 ważenie”, „3 pomiary”. */
  noun?: [string, string, string];
  empty?: string;
  /** Okna do wyboru; pierwsze jest domyślne (CW1: progres ćwiczeń ma 90 dni i rok). */
  ranges?: WeightRange[];
}) {
  const [range, setRange] = useState<WeightRange>(ranges[0]);
  const series = weightSeries(entries, range, localDayKey(), W, H);

  return (
    <div className="space-y-2" data-testid="weight-chart">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="Zakres wykresu">
          {ranges.map((r) => (
            <Button
              key={r}
              size="sm"
              variant={range === r ? "secondary" : "ghost"}
              className="coarse:h-11"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
            >
              {r === 365 ? "Rok" : `${r} dni`}
            </Button>
          ))}
        </div>
        {series && (
          <p className="ui-meta">
            {series.min.toFixed(1)}–{series.max.toFixed(1)} {unit}
          </p>
        )}
      </div>

      {series ? (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${label}, ostatnie ${range} dni: ${series.points.length} ${pluralPl(series.points.length, noun)} od ${series.points[0].kg.toFixed(1)} ${unit} do ${series.points[series.points.length - 1].kg.toFixed(1)} ${unit}, zakres ${series.min.toFixed(1)}–${series.max.toFixed(1)} ${unit}.`}
          className="block h-auto w-full overflow-visible text-primary-ink"
        >
          {series.points.length > 1 && (
            <polyline
              points={series.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {series.points.map((p) => (
            <circle key={p.day} cx={p.x} cy={p.y} r={3} fill="var(--card)" stroke="currentColor" strokeWidth={1.5}>
              <title>{`${p.day}: ${p.kg.toFixed(1)} ${unit}`}</title>
            </circle>
          ))}
        </svg>
      ) : (
        <p className="ui-hint rounded-control border border-dashed border-border/70 px-3 py-6 text-center">
          {empty} w ostatnich {range} dniach.
        </p>
      )}
      {series && (
        <div className="flex justify-between text-2xs tabular-nums text-muted-foreground">
          <span>{series.from}</span>
          <span>{series.to}</span>
        </div>
      )}
    </div>
  );
}
