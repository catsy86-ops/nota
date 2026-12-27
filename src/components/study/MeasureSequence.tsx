import { useState } from "react";
import { Button } from "@/components/ui/button";
import { READINGS, type CircuitTest, type ReadingKey } from "@/lib/study/measure";
import { CircuitReadingField } from "./CircuitReadingField";
import { onFieldsEnter } from "./fieldsEnter";

const KEYS = Object.keys(READINGS) as ReadingKey[];

/**
 * Wpisywanie po kolei (E3): jeden rodzaj wyniku dla wszystkich obwodów, bo tak się mierzy — miernik ustawiony raz, a potem
 * obwód za obwodem. „Dalej” na klawiaturze przechodzi do następnego obwodu.
 */
export function MeasureSequence({ site, circuits, canLeave }: { site: string; circuits: readonly CircuitTest[]; /** Zapisuje pole z fokusem; `false` = zła liczba w polu, więc zostajemy. */ canLeave: () => boolean }) {
  const [key, setKey] = useState<ReadingKey>("pe");
  const done = (k: ReadingKey) => circuits.filter((c) => c[k] !== undefined).length;
  return (
    <div className="space-y-3" data-testid="measure-sequence">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rodzaj wyniku">
        {KEYS.map((k) => (
          <Button key={k} type="button" variant="chip" size="chip-md" aria-pressed={k === key} onClick={() => { if (canLeave()) setKey(k); }}
            className={k === key ? "font-medium" : "text-muted-foreground"}>
            {READINGS[k].label}<span className="font-mono text-xs tabular-nums" aria-label={`wpisane ${done(k)} z ${circuits.length}`}>{done(k)}/{circuits.length}</span>
          </Button>
        ))}
      </div>
      {/* `key`: zmiana rodzaju wyniku zakłada pola od nowa, więc robocza liczba nie przejdzie do innej wielkości. */}
      <div key={key} className="space-y-3" onKeyDown={onFieldsEnter}>
        {circuits.map((c, i) => <CircuitReadingField key={c.id} site={site} circuit={c} reading={key} label={`${i + 1}. ${c.name}`} last={i === circuits.length - 1} />)}
      </div>
      {key === "iso" && <p className="ui-hint">Znak „&gt;”: miernik pokazał wynik ponad zakres, np. &gt;500.</p>}
    </div>
  );
}
