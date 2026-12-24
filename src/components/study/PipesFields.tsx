import { Button } from "@/components/ui/button";
import { useId, useMemo, useRef, useState } from "react";
import { Cable, Cylinder, Mic, Plus, Trash } from "lucide-react";
import { toast } from "@/lib/notify";
import { useDictation } from "@/hooks/useDictation";
import { useLatestRef } from "@/hooks/useLatestRef";
import { mergePipes, parseSpokenPipes } from "@/lib/study/spokenPipes";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { metersLabel, parseMeters, PIPE_NAME_MAX, PIPES_MAX, sumPipes, suggestPipeNames, type Pipe } from "@/lib/study/pipes";
import { fittingKey } from "@/lib/study/fittings";
import { catalogPipes, useCatalogPrefs } from "@/lib/study/catalog";
import { GroupPicker, SystemPicker } from "./SystemPicker";
import { useTradePack } from "./tradeContext";

/** Długość z danych do pola: „24,5” (bez jednostki — „m” stoi obok pola). */
const fieldText = (cm: number) => (cm > 0 ? metersLabel(cm).replace(/ m$/, "") : "");

/**
 * Materiał w metrach we wpisie (rury albo przewody, zależnie od branży budowy; H1.1): nazwa z wymiarem i długość w metrach z przecinkiem. Pigułki średnic są
 * widoczne od razu — stuknięcie dodaje rurę i ustawia kursor w polu metrów (3 stuknięcia do zapisu).
 * Pole metrów trzyma tekst w trakcie pisania („24,”); do formularza idą centymetry, a zły tekst
 * daje 0 cm, które zapis odrzuca (`cleanPipes`).
 */
export function PipesFields({ value, history, onChange }: { value: Pipe[]; history: readonly (readonly Pipe[] | undefined)[]; onChange: (p: Pipe[]) => void }) {
  const listId = useId();
  const { lengths: words, lengthGroups: groups } = useTradePack().material;
  const [groupId, setGroupId] = useState<string | null>(null);
  const group = groups?.find((g) => g.id === groupId) ?? groups?.[0];
  const base = useMemo(() => groups?.flatMap((g) => g.items), [groups]);
  const names = useMemo(() => suggestPipeNames(history, value.map((p) => p.name), base), [history, value, base]);
  const [texts, setTexts] = useState<string[]>(() => value.map((p) => fieldText(p.cm)));
  const meterRefs = useRef<(HTMLInputElement | null)[]>([]);
  const prefs = useCatalogPrefs();
  // Pigułki: ostatnio używane rury, potem katalog wybranego systemu (H1.5); bez już dodanych.
  const taken = new Set(value.map((p) => fittingKey(p.name)));
  const recent = sumPipes(history).map((p) => p.name).filter((n) => !taken.has(fittingKey(n))).slice(0, 3);
  const shown = new Set([...taken, ...recent.map(fittingKey)]);
  const chipNames = [...recent, ...(group ? group.items : catalogPipes(prefs.system)).filter((n) => !shown.has(fittingKey(n)))];

  const setRow = (i: number, patch: Partial<Pipe>) => onChange(value.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const add = (name = "") => {
    haptic("tap");
    onChange([...value, { name, cm: 0 }]);
    setTexts((t) => [...t, ""]);
    // Po dodaniu z pigułki od razu metry; pusta pozycja zaczyna od nazwy.
    const i = value.length;
    requestAnimationFrame(() => (name ? meterRefs.current[i] : document.getElementById(`${listId}-name-${i}`))?.focus());
  };
  const remove = (i: number) => {
    onChange(value.filter((_, j) => j !== i));
    setTexts((t) => t.filter((_, j) => j !== i));
  };
  const setMeters = (i: number, text: string) => {
    setTexts((t) => t.map((x, j) => (j === i ? text : x)));
    setRow(i, { cm: parseMeters(text) ?? 0 });
  };

  // B2.7: dyktowanie rur jak kształtek — „pex 16 dwadzieścia cztery metry, rura 20 dwanaście i pół”.
  const valueRef = useLatestRef(value);
  const dictation = useDictation((spoken) => {
    const parsed = parseSpokenPipes(spoken, names);
    if (parsed.length === 0) {
      toast(`Nie rozpoznano ${words.gen}`, { id: "pipes-dictation", description: `Rozpoznany tekst: „${spoken}”. Powiedz np. „${words.spoken}”.` });
      return;
    }
    const next = mergePipes(valueRef.current, parsed);
    valueRef.current = next;
    onChange(next);
    setTexts(next.map((p) => fieldText(p.cm)));
    haptic("success");
    toast.success(`Dodano: ${parsed.map((p) => `${p.name} ${metersLabel(p.cm)}`).join(", ")}`, { id: "pipes-dictation" });
  });

  const chips = value.length < PIPES_MAX && (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Dodaj ${words.acc}`}>
      {chipNames.map((n) => (
        <Button key={n} type="button" onClick={() => add(n)} variant="chip-soft" size="chip">
          {n}
        </Button>
      ))}
      <Button type="button" onClick={() => add()} variant="chip" size="chip" className="text-muted-foreground">
        <Plus className="size-3.5" aria-hidden />{words.other}
      </Button>
      {dictation.supported && words.spoken && (
        <Button type="button" onClick={() => { haptic("tap"); dictation.toggle(); }} aria-pressed={dictation.listening} variant={dictation.listening ? "default" : "chip"} size="chip"
          aria-label={dictation.listening ? `Zakończ dyktowanie ${words.gen}` : `Dyktuj ${words.accMany}`} title={`Powiedz np. „${words.spoken}”`}>
          <Mic className={cn("size-3.5", dictation.listening && "animate-pulse")} aria-hidden />{dictation.listening ? "Słucham…" : "Dyktuj"}
        </Button>
      )}
    </div>
  );

  return (
    <fieldset className="min-w-0 space-y-2" data-testid="pipes">
      <legend className="flex items-center gap-2 text-sm font-medium">{groups ? <Cable className="size-4 text-primary-ink" aria-hidden /> : <Cylinder className="size-4 text-primary-ink" aria-hidden />}{words.title}</legend>
      <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      {value.length > 0 && (
        <ul className="space-y-2">
          {value.map((p, i) => {
            const text = texts[i] ?? "";
            const invalid = text.trim() !== "" && parseMeters(text) === null;
            return (
              <li key={i} className="flex items-center gap-1.5">
                <input
                  id={`${listId}-name-${i}`}
                  value={p.name}
                  list={listId}
                  maxLength={PIPE_NAME_MAX}
                  onChange={(e) => setRow(i, { name: e.target.value })}
                  placeholder={`np. ${words.example}`}
                  aria-label={`${words.one} ${i + 1}: nazwa`}
                  className="h-10 min-w-0 flex-1 rounded-field border border-input bg-background px-2.5 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
                />
                <label className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                  <input
                    ref={(el) => { meterRefs.current[i] = el; }}
                    value={text}
                    inputMode="decimal"
                    enterKeyHint="done"
                    onChange={(e) => setMeters(i, e.target.value)}
                    placeholder="0"
                    aria-label={`${p.name || `${words.one} ${i + 1}`}: metry`}
                    aria-invalid={invalid || undefined}
                    className={cn(
                      "h-10 w-16 rounded-field border bg-background px-2 text-right font-mono text-base tabular-nums text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11",
                      invalid ? "border-destructive" : "border-input",
                    )}
                  />
                  m
                </label>
                <Button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={`Usuń ${words.acc} ${p.name || i + 1}`}
                  variant="outline" size="icon" className="size-10 shrink-0 text-muted-foreground"
                >
                  <Trash className="size-4" aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {value.some((_, i) => (texts[i] ?? "").trim() !== "" && parseMeters(texts[i]) === null) && (
        <p role="alert" className="text-sm text-destructive-ink">Wpisz metry jak 24, 24,5 albo 3,75.</p>
      )}
      {value.length < PIPES_MAX && (groups ? <GroupPicker groups={groups} value={group?.id} onChange={setGroupId} label={`Rodzaj: ${words.accMany}`} /> : <SystemPicker />)}
      {chips}
    </fieldset>
  );
}
