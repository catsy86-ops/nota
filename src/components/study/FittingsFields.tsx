import { Button } from "@/components/ui/button";
import { useId, useMemo, useState } from "react";
import { Mic, Minus, Package, Plus, Trash } from "lucide-react";
import { toast } from "sonner";
import { useDictation } from "@/hooks/useDictation";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { FITTING_NAME_MAX, FITTING_QTY_MAX, FITTINGS_MAX, fittingKey, fittingsLine, sumFittings, suggestFittingNames, type Fitting } from "@/lib/study/fittings";
import { catalogFittings, useCatalogPrefs } from "@/lib/study/catalog";
import { GroupPicker, SystemPicker } from "./SystemPicker";
import { useTradePack } from "./tradeContext";
import { mergeFittings, parseSpokenFittings } from "@/lib/study/spokenFittings";
import { cardVariant } from "@/components/ui/card";
import { useLatestRef } from "@/hooks/useLatestRef";

/**
 * Materiał w sztukach we wpisie (kształtki albo osprzęt, zależnie od branży budowy): nazwa z podpowiedziami
 * z poprzednich wpisów i pigułki — ostatnio używane oraz katalog systemu i średnicy (H1.5) albo grup branży.
 * Widoczne od razu, bez osobnego „Dodaj kształtki”. Liczba sztuk
 * z dużymi −/+ pod kciuk. Wiersze w trakcie pisania mogą mieć pustą nazwę — czyści je
 * dopiero zapis wpisu (`cleanFittings` w `entryFields`). Mikrofon dyktuje kilka pozycji
 * naraz („kolano 16 cztery sztuki, trójnik 16 dwa”) — parser w `spokenFittings.ts`.
 */
export function FittingsFields({ value, history, onChange }: { value: Fitting[]; history: readonly (readonly Fitting[] | undefined)[]; onChange: (f: Fitting[]) => void }) {
  const listId = useId();
  const { pieces: words, pieceGroups: groups } = useTradePack().material;
  const [groupId, setGroupId] = useState<string | null>(null);
  const group = groups?.find((g) => g.id === groupId) ?? groups?.[0];
  const base = useMemo(() => groups?.flatMap((g) => g.items), [groups]);
  const names = useMemo(() => suggestFittingNames(history, value.map((f) => f.name), base), [history, value, base]);
  // Pisownia nazw do dopasowania dyktowania: wszystkie znane, także już dodane do wpisu.
  const known = useMemo(() => suggestFittingNames(history, [], base), [history, base]);
  const setRow = (i: number, patch: Partial<Fitting>) => onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const add = (name = "") => {
    // Ta sama pozycja z pigułki drugi raz dokłada sztukę, zamiast dublować wiersz.
    const i = name ? value.findIndex((f) => fittingKey(f.name) === fittingKey(name)) : -1;
    if (i >= 0) { setRow(i, { qty: Math.min(FITTING_QTY_MAX, value[i].qty + 1) }); return; }
    onChange([...value, { name, qty: 1 }]);
  };
  const prefs = useCatalogPrefs();
  const taken = new Set(value.map((f) => fittingKey(f.name)));
  const recent = sumFittings(history).map((f) => f.name).filter((n) => !taken.has(fittingKey(n))).slice(0, 4);
  const shown = new Set([...taken, ...recent.map(fittingKey)]);
  const catalog = (group ? group.items : catalogFittings(prefs.system, prefs.size)).filter((n) => !shown.has(fittingKey(n)));

  // Kilka wyników mowy potrafi przyjść między renderami — lista z refu, żeby żaden nie zginął.
  const valueRef = useLatestRef(value);
  const dictation = useDictation((spoken) => {
    const parsed = parseSpokenFittings(spoken, known);
    if (parsed.length === 0) {
      toast(`Nie rozpoznano ${words.gen}`, { id: "fittings-dictation", description: `Rozpoznany tekst: „${spoken}”. Powiedz np. „${words.spoken}”.` });
      return;
    }
    const next = mergeFittings(valueRef.current, parsed);
    valueRef.current = next;
    onChange(next);
    haptic("success");
    toast.success(`Dodano: ${fittingsLine(parsed)}`, { id: "fittings-dictation" });
  });
  const mic = dictation.supported && words.spoken && (
    <button
      type="button"
      onClick={() => { haptic("tap"); dictation.toggle(); }}
      aria-pressed={dictation.listening}
      aria-label={dictation.listening ? `Zakończ dyktowanie ${words.gen}` : `Dyktuj ${words.accMany}`}
      title={`Powiedz np. „${words.spoken}”`}
      className={cn(
        "pressable inline-flex shrink-0 items-center gap-1.5 rounded-card border px-3 py-2 text-sm coarse:min-h-12",
        dictation.listening ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted",
      )}
    >
      <Mic className={cn("size-4", dictation.listening && "animate-pulse")} aria-hidden />
      {dictation.listening ? "Słucham…" : "Dyktuj"}
    </button>
  );

  return (
    <fieldset className={cn(cardVariant(), "min-w-0 space-y-2 p-3")} data-testid="fittings">
      <legend className="sr-only">{words.title}</legend>
      <p className="flex items-center gap-2 text-sm font-medium"><Package className="size-4 text-primary-ink" aria-hidden />{words.title}</p>
      <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      {value.length > 0 && <ul className="space-y-2">
        {value.map((f, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <input
              value={f.name}
              list={listId}
              maxLength={FITTING_NAME_MAX}
              onChange={(e) => setRow(i, { name: e.target.value })}
              placeholder={`np. ${words.example}`}
              aria-label={`${words.one} ${i + 1}: nazwa`}
              className="h-10 min-w-0 flex-1 rounded-field border border-input bg-background px-2.5 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
            />
            {/* „−” przy 1 sztuce usuwa pozycję — bez osobnego „×”, który nie mieścił się w 390 px. */}
            <button
              type="button"
              onClick={() => (f.qty <= 1 ? onChange(value.filter((_, j) => j !== i)) : setRow(i, { qty: f.qty - 1 }))}
              aria-label={f.qty <= 1 ? `Usuń ${words.acc} ${f.name || i + 1}` : `${f.name || words.one}: mniej`}
              className="pressable grid size-10 shrink-0 place-items-center rounded-field border border-border text-muted-foreground coarse:size-11"
            >
              {f.qty <= 1 ? <Trash className="size-4" aria-hidden /> : <Minus className="size-4" aria-hidden />}
            </button>
            <span className="w-8 shrink-0 text-center font-mono text-base font-semibold tabular-nums" aria-label={`${f.qty} szt.`} data-testid="fitting-qty">{f.qty}</span>
            <Button type="button" onClick={() => setRow(i, { qty: Math.min(FITTING_QTY_MAX, f.qty + 1) })} aria-label={`${f.name || words.one}: więcej`} variant="outline" size="icon" className="size-10 shrink-0 text-muted-foreground">
              <Plus className="size-4" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>}
      {value.length < FITTINGS_MAX && (
        <div className="space-y-2">
          {recent.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${words.title} — ostatnio używane`}>
              {recent.map((n) => (
                <Button key={n} type="button" onClick={() => add(n)} variant="chip-soft" size="chip">
                  {n}
                </Button>
              ))}
            </div>
          )}
          {groups ? <GroupPicker groups={groups} value={group?.id} onChange={setGroupId} label={`Grupa: ${words.accMany}`} /> : <SystemPicker sizes />}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${words.title} z katalogu`}>
            {catalog.map((n) => (
              <Button key={n} type="button" onClick={() => add(n)} variant="chip-soft" size="chip">
                {n}
              </Button>
            ))}
            <Button type="button" onClick={() => add()} variant="chip" size="chip" className="text-muted-foreground">
              <Plus className="size-3.5" aria-hidden />{words.other}
            </Button>
            {mic}
          </div>
        </div>
      )}
    </fieldset>
  );
}
