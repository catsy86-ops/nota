import { LoaderCircle, Pipette, Plus, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Slider } from "@/components/ui/slider";
import { lengthLabel, measureRoute } from "@/lib/plans/geometry";
import type { SystemType } from "@/lib/plans/model";
import { cn } from "@/lib/utils";
import { SystemSelect } from "./PlanPanel";
import { usePlanTrades } from "./planTrades";
import { planSection, planHeading, pct } from "./planUi";

/** Propozycja trasy z obrazu — żyje w edytorze; do analizy trafia po „Dodaj” jako trasa do weryfikacji. */
export interface RouteProposal {
  id: string;
  pts: number[];
  confidence: number;
}

export type DetectRun = { state: "idle" } | { state: "running" } | { state: "error"; message: string };

export function DetectSection({ picking, onPick, color, tolerance, onTolerance, system, onSystem, run, proposals, mpp, focusId, onFocus, onDetect, onCancel, onAdd, onReject, onAddAll }: {
  picking: boolean;
  onPick: (on: boolean) => void;
  color: string | null;
  tolerance: number;
  onTolerance: (v: number) => void;
  system: SystemType;
  onSystem: (s: SystemType) => void;
  run: DetectRun;
  proposals: readonly RouteProposal[];
  mpp: number | null;
  focusId: string | null;
  onFocus: (id: string | null) => void;
  onDetect: () => void;
  onCancel: () => void;
  onAdd: (p: RouteProposal) => void;
  onReject: (id: string) => void;
  onAddAll: () => void;
}) {
  const electric = usePlanTrades()[0] === "elektryk";
  return (
    <section className={planSection} aria-label="Propozycje tras" data-testid="plan-detect">
      <h3 className={planHeading}><Sparkles className="size-4" aria-hidden />Propozycje tras <Badge variant="secondary" className="px-1.5 py-0.5 text-2xs font-medium normal-case tracking-normal">eksperymentalne</Badge></h3>
      <p className="ui-hint">Wskaż pipetą kolor {electric ? "przewodu" : "rury"} — program znajdzie linie w tym kolorze, inne pominie.</p>
      <div className="flex items-center gap-2">
        <Button type="button" variant={picking ? "default" : "outline"} onClick={() => onPick(!picking)} aria-pressed={picking} className="pressable flex-1 coarse:h-11">
          <Pipette className="mr-1.5 size-4" aria-hidden />{picking ? `Stuknij ${electric ? "przewód" : "rurę"} na planie` : color ? "Zmień kolor" : `Wskaż kolor ${electric ? "przewodu" : "rury"}`}
        </Button>
        {color && <span className="size-9 shrink-0 rounded-control border border-border" style={{ backgroundColor: color }} role="img" aria-label={`Wskazany kolor: ${color}`} title={color} data-testid="plan-detect-color" />}
      </div>
      {color && (
        <>
          <Field label="Instalacja dla tego koloru">{(p) => <SystemSelect {...p} value={system} onChange={onSystem} />}</Field>
          {/* Suwak nie jest polem formularza (`label for` nie trafi w kciuk) — nazwa idzie przez `aria-label` kciuka. */}
          <div className="space-y-2.5">
            <p className="flex justify-between ui-label" aria-hidden><span>Tolerancja koloru</span><span className="font-mono tabular-nums text-muted-foreground">{pct(tolerance)}</span></p>
            <Slider min={0.05} max={0.6} step={0.05} value={[tolerance]} onValueChange={([v]) => onTolerance(v)} aria-label="Tolerancja koloru" className="coarse:py-2" />
          </div>
          {run.state === "running" ? (
            <div className="grid grid-cols-[1fr_auto] gap-2" role="status" aria-live="polite">
              <p className="flex items-center gap-2 text-sm"><LoaderCircle className="size-4 animate-spin" aria-hidden />Szukam tras…</p>
              <Button type="button" variant="outline" onClick={onCancel} className="pressable coarse:h-11">Anuluj</Button>
            </div>
          ) : (
            <Button type="button" onClick={onDetect} className="pressable w-full coarse:h-11">Szukaj tras</Button>
          )}
        </>
      )}
      {run.state === "error" && <p role="alert" className="text-sm text-destructive-ink">{run.message}</p>}
      {proposals.length > 0 && (
        <div className="space-y-1.5" data-testid="plan-detect-proposals">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Znalezione ({proposals.length})</p>
            <Button type="button" variant="ghost" onClick={onAddAll} className="pressable h-9 px-2 text-xs coarse:h-11">Dodaj wszystkie</Button>
          </div>
          <ul className="space-y-0.5">
            {proposals.map((p, i) => (
              <li key={p.id} className={cn("flex items-center gap-1 rounded-control px-1.5", focusId === p.id && "bg-primary/10")}
                onMouseEnter={() => onFocus(p.id)} onMouseLeave={() => onFocus(null)} onFocusCapture={() => onFocus(p.id)}>
                <span className="min-w-0 flex-1 truncate py-1.5 text-sm">
                  Propozycja {i + 1} · <span className="font-mono tabular-nums">{lengthLabel(measureRoute({ pts: p.pts, verified: false }, mpp)).replace(" (bez skali)", "")}</span>
                  <span className="text-xs text-muted-foreground"> · pewność {pct(p.confidence)}</span>
                </span>
                <Button type="button" onClick={() => onAdd(p)} aria-label={`Dodaj propozycję ${i + 1}`}
                  variant="ghost" size="icon" className="shrink-0 text-primary-ink hover:bg-primary/10 hover:text-primary-ink">
                  <Plus className="size-4" aria-hidden />
                </Button>
                <Button type="button" onClick={() => onReject(p.id)} aria-label={`Odrzuć propozycję ${i + 1}`}
                  variant="ghost" size="icon" className="shrink-0 text-muted-foreground">
                  <X className="size-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          <p className="ui-hint">Dodane trasy są „do weryfikacji” — zatwierdź je po sprawdzeniu.</p>
        </div>
      )}
    </section>
  );
}
