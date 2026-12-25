import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ChevronDown, Copy, Ellipsis, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  CIRCUIT_NAME_MAX, CIRCUIT_NOTE_MAX, circuitFacts, parseReading, polarityLabel, PROTECTION_MAX, READINGS, readingText, VERDICT_LABEL,
  type CircuitTest, type ReadingKey,
} from "@/lib/study/measure";
import { patchCircuit } from "@/lib/study/measureStore";
import { DraftField } from "./DraftField";

const WRONG_NUMBER = "Wpisz liczbę, np. 0,35";

/** Enter przechodzi do następnego pola obwodu, w ostatnim chowa klawiaturę. */
function onEditorKey(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  const fields = [...e.currentTarget.querySelectorAll("input")];
  const next = fields[fields.indexOf(e.target) + 1];
  if (next) next.focus(); else e.target.blur();
}

/** Wybór jednej z dwóch odpowiedzi; ponowne stuknięcie czyści. Bez kolorów oceny — to wpis człowieka, nie wynik aplikacji. */
function Choice<T extends string | boolean>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T | undefined; onChange: (v: T | undefined) => void }) {
  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <p className="ui-label" aria-hidden>{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Button key={String(o.value)} type="button" variant="chip" size="chip-md" aria-pressed={value === o.value}
            onClick={() => onChange(value === o.value ? undefined : o.value)}
            className={value === o.value ? "font-medium" : "text-muted-foreground"}>
            {o.label[0].toUpperCase() + o.label.slice(1)}
          </Button>
        ))}
      </div>
    </div>
  );
}

function CircuitEditor({ site, circuit: c }: { site: string; circuit: CircuitTest }) {
  /**
   * „>” liczby, która jest jeszcze w polu, a nie w danych; `null` = pokazujemy zapisany wynik. Nowa liczba zaczyna bez
   * „>” — inaczej poprawka „>500” na „0,3” trafiłaby do protokołu jako „>0,3”.
   */
  const [overDraft, setOverDraft] = useState<boolean | null>(null);
  const over = overDraft ?? c.isoOver === true;
  const patch = (p: Partial<Omit<CircuitTest, "id">>) => { patchCircuit(site, c.id, p); };

  function commitReading(key: ReadingKey, raw: string): string | null {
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

  const readingField = (key: ReadingKey) => (
    <DraftField label={READINGS[key].label} unit={READINGS[key].unit} value={readingText(c[key])} commit={(raw) => commitReading(key, raw)}
      inputMode="decimal" enterKeyHint="next" maxLength={12} placeholder="—" inputClassName="px-2.5 font-mono tabular-nums"
      {...(key === "iso" ? {
        // Powrót do zapisanej liczby oddaje jej „>”.
        onInput: (e: FormEvent<HTMLInputElement>) => {
          if (c.iso !== undefined) setOverDraft(e.currentTarget.value.trim() === readingText(c.iso) ? null : overDraft ?? false);
        },
        before: (
          <Button type="button" variant="outline" size="icon" aria-pressed={over} onClick={toggleOver} aria-label="Wynik izolacji ponad zakres miernika" title="Miernik pokazał wynik ponad zakres"
            className="h-10 shrink-0 font-mono text-base text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground">{">"}</Button>
        ),
      } : {})} />
  );

  return (
    <div className="space-y-3 border-t border-dashed border-border px-3 pb-3 pt-2.5" onKeyDown={onEditorKey}>
      <DraftField label="Nazwa obwodu" value={c.name} maxLength={CIRCUIT_NAME_MAX} enterKeyHint="next"
        commit={(raw) => { if (!raw.trim()) return "Wpisz nazwę obwodu"; patch({ name: raw }); return null; }} />
      <div className="grid grid-cols-2 items-start gap-x-2 gap-y-3">
        <DraftField label="Zabezpieczenie" value={c.protection ?? ""} maxLength={PROTECTION_MAX} enterKeyHint="next" placeholder="np. B16" inputClassName="px-2.5 font-mono"
          commit={(raw) => { patch({ protection: raw }); return null; }} />
        {readingField("pe")}
        {readingField("iso")}
        {readingField("loop")}
        {readingField("rcdMa")}
        {readingField("rcdMs")}
      </div>
      <p className="ui-hint">Znak „&gt;” przy izolacji: miernik pokazał wynik ponad zakres, np. &gt;500.</p>
      <Choice label="Biegunowość" value={c.polarity} onChange={(polarity) => patch({ polarity })}
        options={[{ value: true, label: polarityLabel(true) }, { value: false, label: polarityLabel(false) }]} />
      <Choice label="Ocena osoby mierzącej" value={c.verdict} onChange={(verdict) => patch({ verdict })}
        options={[{ value: "ok", label: VERDICT_LABEL.ok }, { value: "bad", label: VERDICT_LABEL.bad }]} />
      <DraftField label="Uwagi" value={c.note ?? ""} maxLength={CIRCUIT_NOTE_MAX} enterKeyHint="done" placeholder="np. puszka za lodówką"
        commit={(raw) => { patch({ note: raw }); return null; }} />
    </div>
  );
}

/** Wiersz listy obwodów: numer jak w tabeli PDF, nazwa, zabezpieczenie i odczyty; po rozwinięciu pola do wpisania. */
export function MeasureCircuitRow({ site, circuit: c, index, open, onToggle, onCopy, onRemove }: { site: string; circuit: CircuitTest; index: number; open: boolean; onToggle: () => void; onCopy: () => void; onRemove: () => void }) {
  const facts = circuitFacts(c);
  return (
    <li className={cardVariant()} data-testid="measure-circuit">
      <div className="flex items-start gap-1 pr-1">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`obwod-${c.id}`}
          className="pressable flex min-w-0 flex-1 items-start gap-2 rounded-card px-3 py-2.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">
          <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex items-baseline gap-2 text-sm">
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{index + 1}.</span>
              <span className="min-w-0 flex-1 break-words font-medium">{c.name}</span>
            </span>
            {!open && (
              <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {c.protection && <span className="break-words font-mono text-foreground">{c.protection}</span>}
                {facts.length === 0 ? <span>bez wyników</span> : facts.map((f) => (
                  <span key={f.label}>{f.label} <span className="font-mono tabular-nums text-foreground">{f.value}</span></span>
                ))}
              </span>
            )}
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" aria-label={`Opcje obwodu: ${c.name}`} variant="ghost" size="icon" className="mt-0.5 shrink-0 text-muted-foreground coarse:mt-0">
              <Ellipsis className="size-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem onSelect={onCopy} className="gap-2 coarse:min-h-11"><Copy className="size-4" aria-hidden />Kopiuj obwód</DropdownMenuItem>
            <DropdownMenuItem onSelect={onRemove} className="gap-2 text-destructive-ink coarse:min-h-11"><Trash2 className="size-4" aria-hidden />Usuń obwód</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div id={`obwod-${c.id}`} hidden={!open}>{open && <CircuitEditor site={site} circuit={c} />}</div>
    </li>
  );
}
