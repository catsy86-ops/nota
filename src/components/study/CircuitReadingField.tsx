import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { parseReading, READINGS, readingText, type CircuitTest, type ReadingKey } from "@/lib/study/measure";
import { patchCircuit } from "@/lib/study/measureStore";
import { DraftField } from "./DraftField";

const WRONG_NUMBER = "Wpisz liczbę, np. 0,35";

/** Jeden odczyt miernika przy obwodzie: ten sam w edycji obwodu i przy wpisywaniu po kolei (wtedy etykietą jest obwód). */
export function CircuitReadingField({ site, circuit: c, reading: key, label, last = false }: { site: string; circuit: CircuitTest; reading: ReadingKey; label?: string; last?: boolean }) {
  /**
   * „>” liczby, która jest jeszcze w polu, a nie w danych; `null` = pokazujemy zapisany wynik. Nowa liczba zaczyna bez
   * „>” — inaczej poprawka „>500” na „0,3” trafiłaby do protokołu jako „>0,3”.
   */
  const [overDraft, setOverDraft] = useState<boolean | null>(null);
  const over = overDraft ?? c.isoOver === true;
  const patch = (p: Partial<Omit<CircuitTest, "id">>) => { patchCircuit(site, c.id, p); };

  function commit(raw: string): string | null {
    const r = parseReading(raw, key === "iso");
    if (!r) return WRONG_NUMBER;
    if (key === "iso") {
      const isoOver = r.value !== undefined && (r.over || overDraft) ? true : undefined;
      patch({ iso: r.value, isoOver });
      setOverDraft(null);
    } else patch({ [key]: r.value });
    return null;
  }

  function toggleOver() {
    if (c.iso === undefined || overDraft !== null) setOverDraft(!over);
    else patch({ isoOver: over ? undefined : true });
  }

  return (
    <DraftField label={label ?? READINGS[key].label} unit={READINGS[key].unit} value={readingText(c[key])} commit={commit}
      inputMode="decimal" enterKeyHint={last ? "done" : "next"} maxLength={12} placeholder="—" inputClassName="px-2.5 font-mono tabular-nums"
      {...(key === "iso" ? {
        // Powrót do zapisanej liczby oddaje jej „>”.
        onInput: (e: FormEvent<HTMLInputElement>) => {
          if (c.iso !== undefined) setOverDraft(e.currentTarget.value.trim() === readingText(c.iso) ? null : overDraft ?? false);
        },
        before: (
          <Button type="button" variant="outline" size="icon" aria-pressed={over} onClick={toggleOver}
            aria-label={`Wynik izolacji ponad zakres miernika${label ? `: ${label}` : ""}`} title="Miernik pokazał wynik ponad zakres"
            className="h-10 shrink-0 font-mono text-base text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground">{">"}</Button>
        ),
      } : {})} />
  );
}
