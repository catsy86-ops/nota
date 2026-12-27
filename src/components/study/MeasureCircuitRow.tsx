import { useId } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { ArrowDown, ArrowUp, ChevronDown, Copy, Ellipsis, GripVertical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { rcdText } from "@/lib/study/board";
import { setRcdGroup, setRcdType } from "@/lib/study/boardStore";
import {
  CABLE_MAX, CIRCUIT_NAME_MAX, CIRCUIT_NOTE_MAX, circuitFacts, polarityLabel, PROTECTION_MAX, RCD_GROUP_MAX, RCD_TYPES, VERDICT_LABEL,
  type CircuitTest, type RcdType,
} from "@/lib/study/measure";
import { patchCircuit } from "@/lib/study/measureStore";
import { tradePack } from "@/lib/study/trades/registry";
import { CircuitReadingField } from "./CircuitReadingField";
import { DraftField } from "./DraftField";
import { onFieldsEnter } from "./fieldsEnter";

/** Podpowiedzi przewodu z katalogu elektryka, bez słowa „Przewód” — w opisie obwodu wystarczy „YDYp 3×2,5”. */
const CABLES = (tradePack("elektryk").material.lengthGroups ?? []).filter((g) => g.id !== "inne").flatMap((g) => g.items.map((n) => n.replace(/^(Przewód|Kabel) /, "")));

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

function CircuitEditor({ site, circuit: c, groups }: { site: string; circuit: CircuitTest; groups: readonly string[] }) {
  const lists = useId();
  const patch = (p: Partial<Omit<CircuitTest, "id">>) => { patchCircuit(site, c.id, p); };

  return (
    <div className="space-y-3 border-t border-dashed border-border px-3 pb-3 pt-2.5" onKeyDown={onFieldsEnter}>
      <DraftField label="Nazwa obwodu" value={c.name} maxLength={CIRCUIT_NAME_MAX} enterKeyHint="next"
        commit={(raw) => { if (!raw.trim()) return "Wpisz nazwę obwodu"; patch({ name: raw }); return null; }} />
      <div className="grid grid-cols-2 items-start gap-x-2 gap-y-3">
        <DraftField label="Zabezpieczenie" value={c.protection ?? ""} maxLength={PROTECTION_MAX} enterKeyHint="next" placeholder="np. B16" inputClassName="px-2.5 font-mono"
          commit={(raw) => { patch({ protection: raw }); return null; }} />
        <DraftField label="Przewód" value={c.cable ?? ""} maxLength={CABLE_MAX} enterKeyHint="next" placeholder="np. YDYp 3×2,5" inputClassName="px-2.5" list={`${lists}-cable`}
          commit={(raw) => { patch({ cable: raw }); return null; }} />
        <DraftField label="Wyłącznik RCD" value={c.rcdGroup ?? ""} maxLength={RCD_GROUP_MAX} enterKeyHint="next" placeholder="np. RCD 1" inputClassName="px-2.5" list={`${lists}-rcd`}
          commit={(raw) => { setRcdGroup(site, c.id, raw); return null; }} />
        <Field label="Typ RCD" className="min-w-0">
          {(p) => (
            <Select {...p} value={c.rcdType ?? ""} onChange={(e) => setRcdType(site, c.id, (e.target.value || undefined) as RcdType | undefined)} className={cn("w-full", p.className)}>
              <option value="">nie podano</option>
              {RCD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <datalist id={`${lists}-cable`}>{CABLES.map((n) => <option key={n} value={n} />)}</datalist>
      <datalist id={`${lists}-rcd`}>{groups.map((n) => <option key={n} value={n} />)}</datalist>
      <div className="grid grid-cols-2 items-start gap-x-2 gap-y-3">
        <CircuitReadingField site={site} circuit={c} reading="pe" />
        <CircuitReadingField site={site} circuit={c} reading="iso" />
        <CircuitReadingField site={site} circuit={c} reading="loop" />
        <CircuitReadingField site={site} circuit={c} reading="rcdMa" />
        <CircuitReadingField site={site} circuit={c} reading="rcdMs" />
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
export function MeasureCircuitRow({ site, circuit: c, index, count, points, groups, open, onToggle, onMove, onCopy, onRemove }: {
  site: string; circuit: CircuitTest; index: number; /** Ile jest obwodów. */ count: number; /** „Kuchnia: gniazdo ×3”; pusty = nic nie wpięte. */ points: string; /** Nazwy RCD na budowie, do podpowiedzi. */ groups: readonly string[];
  open: boolean; onToggle: () => void; onMove: (to: number) => void; onCopy: () => void; onRemove: () => void;
}) {
  const facts = circuitFacts(c);
  const rcd = rcdText(c);
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: c.id });
  return (
    <li ref={setNodeRef} style={{ transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      className={cn(cardVariant(), isDragging && "relative z-raised shadow-elevation-2")} data-testid="measure-circuit">
      <div className="flex items-start gap-1 pr-1">
        {/* Uchwyt tylko dla palca i myszy; z klawiatury i czytnika kolejność zmienia „Wyżej” i „Niżej” w menu. */}
        {count > 1 && (
          <span aria-hidden data-testid="circuit-handle" title="Przeciągnij, żeby zmienić kolejność" {...listeners}
            className="flex min-h-10 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground active:cursor-grabbing coarse:min-h-11 coarse:w-11">
            <GripVertical className="size-4" />
          </span>
        )}
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`obwod-${c.id}`}
          className={cn("pressable flex min-w-0 flex-1 items-start gap-2 rounded-card py-2.5 pr-3 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11", count > 1 ? "pl-0" : "pl-3")}>
          <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex items-baseline gap-2 text-sm">
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{index + 1}.</span>
              <span className="min-w-0 flex-1 break-words font-medium">{c.name}</span>
            </span>
            {!open && (
              <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {c.protection && <span className="break-words font-mono text-foreground">{c.protection}</span>}
                {c.cable && <span className="break-words text-foreground">{c.cable}</span>}
                {rcd && <span className="break-words">{rcd}</span>}
                {facts.length === 0 ? <span>bez wyników</span> : facts.map((f) => (
                  <span key={f.label}>{f.label} <span className="font-mono tabular-nums text-foreground">{f.value}</span></span>
                ))}
              </span>
            )}
            {points && <span className="block break-words text-xs text-muted-foreground" data-testid="circuit-points">{points}</span>}
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" aria-label={`Opcje obwodu: ${c.name}`} variant="ghost" size="icon" className="mt-0.5 shrink-0 text-muted-foreground coarse:mt-0">
              <Ellipsis className="size-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {count > 1 && (
              <>
                <DropdownMenuItem disabled={index === 0} onSelect={() => onMove(index - 1)} className="gap-2 coarse:min-h-11"><ArrowUp className="size-4" aria-hidden />Wyżej</DropdownMenuItem>
                <DropdownMenuItem disabled={index === count - 1} onSelect={() => onMove(index + 1)} className="gap-2 coarse:min-h-11"><ArrowDown className="size-4" aria-hidden />Niżej</DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem onSelect={onCopy} className="gap-2 coarse:min-h-11"><Copy className="size-4" aria-hidden />Kopiuj obwód</DropdownMenuItem>
            <DropdownMenuItem onSelect={onRemove} className="gap-2 text-destructive-ink coarse:min-h-11"><Trash2 className="size-4" aria-hidden />Usuń obwód</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div id={`obwod-${c.id}`} hidden={!open}>{open && <CircuitEditor site={site} circuit={c} groups={groups} />}</div>
    </li>
  );
}
