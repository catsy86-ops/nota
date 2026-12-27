import { Plus, Trash, X } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Field, type FieldControlProps } from "@/components/ui/field";
import type { FittingProposal } from "@/lib/plans/fittings";
import { isElectricSymbol, type DetectedSymbol, type SymbolType, type SystemType } from "@/lib/plans/model";
import { SYMBOL_META, symbolSystem, symbolTypesFor, SYSTEM_META, systemsFor } from "@/lib/plans/systems";
import { cn } from "@/lib/utils";
import { usePlanTrades } from "./planTrades";
import { planSection, planHeading, pct } from "./planUi";

function OptionalSystem({ value, onChange, ...control }: { value: SystemType | undefined; onChange: (s: SystemType | undefined) => void } & Partial<FieldControlProps>) {
  const trades = usePlanTrades();
  return (
    <Select {...control} value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as SystemType | undefined)} className="w-full">
      <option value="">— bez instalacji —</option>
      {systemsFor(trades, value).map((s) => <option key={s} value={s}>{SYSTEM_META[s].label} ({SYSTEM_META[s].short})</option>)}
    </Select>
  );
}

/** Narzędzie „Symbol”: jaki symbol postawi stuknięcie. */
export function SymbolPlaceSection({ type, onType, system, onSystem }: { type: SymbolType; onType: (t: SymbolType) => void; system: SystemType | undefined; onSystem: (s: SystemType | undefined) => void }) {
  const trades = usePlanTrades();
  const types = symbolTypesFor(trades, type);
  return (
    <section className={planSection} aria-label="Nowy symbol" data-testid="plan-symbol-place">
      <h3 className={planHeading}>Nowy symbol</h3>
      <p className="text-sm">Stuknij miejsce na planie, żeby postawić symbol.</p>
      <ToggleGroup variant="plain" aria-label="Rodzaj symbolu" value={type} onValueChange={(v) => onType(v as SymbolType)} className="grid grid-cols-2 gap-1.5">
        {types.map((t) => (
          <ToggleGroupItem key={t} value={t}
            className={cn("min-h-10 rounded-control border px-2 text-left text-sm coarse:min-h-11",
              type === t ? "border-primary bg-primary/10 font-medium" : "border-border/60 hover:bg-muted")}>
            {SYMBOL_META[t].label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {!isElectricSymbol(type) && <Field label="Instalacja">{(p) => <OptionalSystem {...p} value={system} onChange={onSystem} />}</Field>}
    </section>
  );
}

/** Zaznaczony symbol: rodzaj, instalacja, zatwierdzenie, pochodzenie, usunięcie. */
export function SymbolSection({ symbol, onChange, onDelete }: { symbol: DetectedSymbol; onChange: (s: DetectedSymbol) => void; onDelete: () => void }) {
  const trades = usePlanTrades();
  return (
    <section className={planSection} aria-label="Zaznaczony symbol" data-testid="plan-symbol-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 className={planHeading}>Symbol</h3>
        <span className="text-xs text-muted-foreground">{symbol.manual ? "dodany ręcznie" : `z ${symbol.confidence !== undefined ? `geometrii · ${pct(symbol.confidence)}` : "rozpoznania"}`}</span>
      </div>
      <Field label="Rodzaj">
        {(p) => (
          <Select {...p} value={symbol.type} onChange={(e) => onChange({ ...symbol, type: e.target.value as SymbolType })} className="w-full">
            {symbolTypesFor(trades, symbol.type).map((t) => <option key={t} value={t}>{SYMBOL_META[t].label}</option>)}
          </Select>
        )}
      </Field>
      {!isElectricSymbol(symbol.type) && <Field label="Instalacja">
        {(p) => <OptionalSystem {...p} value={symbol.system} onChange={(system) => { const { system: _s, ...rest } = symbol; onChange(system ? { ...rest, system } : rest); }} />}
      </Field>}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={symbol.verified} onCheckedChange={(v) => onChange({ ...symbol, verified: v === true })} />
        Zatwierdzony
      </label>
      <Button type="button" variant="outline" onClick={onDelete} className="pressable w-full text-destructive-ink coarse:h-11"><Trash className="mr-1.5 size-4" aria-hidden />Usuń symbol</Button>
    </section>
  );
}

/** Kolana i trójniki z geometrii tras + lista symboli na planie. */
export function FittingsSection({ proposals, symbols, routesCount, selectedId, focusId, onFocus, onPropose, onAdd, onReject, onAddAll, onSelect }: {
  proposals: readonly (FittingProposal & { id: string })[];
  symbols: readonly DetectedSymbol[];
  routesCount: number;
  selectedId: string | null;
  focusId: string | null;
  onFocus: (id: string | null) => void;
  onPropose: () => void;
  onAdd: (p: FittingProposal & { id: string }) => void;
  onReject: (id: string) => void;
  onAddAll: () => void;
  onSelect: (id: string) => void;
}) {
  const plumbing = usePlanTrades().includes("hydraulik") || routesCount > 0;
  return (
    <section className={planSection} aria-label="Symbole" data-testid="plan-symbols">
      <h3 className={planHeading}>Symbole ({symbols.length})</h3>
      {plumbing && <Button type="button" variant="outline" onClick={onPropose} disabled={routesCount === 0} className="pressable w-full coarse:h-11">Zaproponuj kolana i trójniki z tras</Button>}
      {!plumbing && symbols.length === 0 && <p className="text-sm text-muted-foreground">Brak symboli. Wybierz „Symbol” i stuknij miejsce na planie.</p>}
      {proposals.length > 0 && (
        <div className="space-y-1" data-testid="plan-fitting-proposals">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Do sprawdzenia ({proposals.length})</p>
            <Button type="button" variant="ghost" onClick={onAddAll} className="pressable h-9 px-2 text-xs coarse:h-11">Dodaj wszystkie</Button>
          </div>
          <ul className="space-y-0.5">
            {proposals.map((p) => (
              <li key={p.id} className={cn("flex items-center gap-1 rounded-control px-1.5", focusId === p.id && "bg-primary/10")} onMouseEnter={() => onFocus(p.id)} onMouseLeave={() => onFocus(null)}>
                <span className="min-w-0 flex-1 truncate py-1.5 text-sm">{SYMBOL_META[p.type].label} · {SYSTEM_META[p.system].short} <span className="text-xs text-muted-foreground">· pewność {pct(p.confidence)}</span></span>
                <Button type="button" onClick={() => onAdd(p)} aria-label={`Dodaj: ${SYMBOL_META[p.type].label}`}
                  variant="ghost" size="icon" className="shrink-0 text-primary-ink hover:bg-primary/10 hover:text-primary-ink"><Plus className="size-4" aria-hidden /></Button>
                <Button type="button" onClick={() => onReject(p.id)} aria-label={`Odrzuć: ${SYMBOL_META[p.type].label}`}
                  variant="ghost" size="icon" className="shrink-0 text-muted-foreground"><X className="size-4" aria-hidden /></Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {symbols.length > 0 && (
        <ul className="space-y-0.5">
          {symbols.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onSelect(s.id)} aria-pressed={s.id === selectedId}
                className={cn("flex min-h-10 w-full items-center gap-2 rounded-control px-2 text-left text-sm hover:bg-muted outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11", s.id === selectedId && "bg-muted")}>
                <span aria-hidden className="size-3 shrink-0 rounded-full border-2" style={{ borderColor: SYSTEM_META[symbolSystem(s) ?? "unknown"].color }} />
                <span className="min-w-0 flex-1 truncate">{SYMBOL_META[s.type].label}{s.system ? ` · ${SYSTEM_META[s.system].short}` : ""}</span>
                <span className="text-xs text-muted-foreground">{s.verified ? (s.manual ? "ręczny" : "zatwierdzony") : "do sprawdzenia"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
