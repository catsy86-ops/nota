import { useState } from "react";
import { Trash } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, type FieldControlProps } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { shortCable } from "@/lib/plans/summary";
import { calibrationError, distance, lengthLabel, measureRoute, parseDecimal, polylineLength } from "@/lib/plans/geometry";
import { cleanDiameter, isElectricSystem, PLAN_CABLE_MAX, PLAN_LABEL_MAX, type PipeRoute, type PlanCalibration, type PlanPoint, type SystemType } from "@/lib/plans/model";
import { COMMON_DIAMETERS, SYSTEM_META, systemsFor } from "@/lib/plans/systems";
import type { DiameterSuggestion } from "@/lib/plans/assign";
import { cn } from "@/lib/utils";
import { TRADE_PACKS } from "@/lib/study/trades/registry";
import { usePlanTrades } from "./planTrades";
import { planSection, planHeading } from "./planUi";

export type EditorMode = "select" | "route" | "calibrate" | "symbol" | "measure" | "mark";

const fmt = (n: number, d = 2) => n.toLocaleString("pl-PL", { maximumFractionDigits: d });

const CABLES = (TRADE_PACKS.elektryk.material.lengthGroups ?? []).flatMap((g) => g.items);

/** Rodzaj przewodu: podpowiedzi z katalogu elektryka albo własny. Zapis po wyjściu z pola lub Enterze. */
function CableField({ value, onCommit }: { value: string; onCommit: (cable: string) => void }) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) { setShown(value); setText(value); }
  const commit = () => { const next = text.replace(/\s+/g, " ").trim(); if (next !== value) onCommit(next); };
  return (
    <>
      <Field label="Przewód">
        {(p) => <Input {...p} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
          list="plan-cables" maxLength={PLAN_CABLE_MAX} placeholder="np. Przewód YDYp 3×2,5" className="coarse:h-11" />}
      </Field>
      <datalist id="plan-cables">{CABLES.map((c) => <option key={c} value={c} />)}</datalist>
    </>
  );
}

export function SystemSelect({ value, onChange, className, ...control }: { value: SystemType; onChange: (s: SystemType) => void } & Partial<FieldControlProps>) {
  const trades = usePlanTrades();
  return (
    <Select {...control} value={value} onChange={(e) => onChange(e.target.value as SystemType)} className={cn("w-full", className)}>
      {systemsFor(trades, value).map((s) => <option key={s} value={s}>{SYSTEM_META[s].label} ({SYSTEM_META[s].short})</option>)}
    </Select>
  );
}

/** Skala: stan, wpisanie znanej długości po dwóch punktach, usunięcie. */
export function ScaleSection({ mode, calibration, calDraft, mpp, onStart, onSave, onCancel, onClear, drawingScale, onUseDrawingScale }: {
  mode: EditorMode;
  calibration: PlanCalibration | null;
  calDraft: readonly PlanPoint[];
  mpp: number | null;
  onStart: () => void;
  onSave: (meters: number) => void;
  onCancel: () => void;
  onClear: () => void;
  /** Skala odczytana z tekstu rysunku PDF (np. 50 dla „1:50”) — propozycja do potwierdzenia, gdy jeszcze nie użyta. */
  drawingScale?: number | null;
  onUseDrawingScale?: () => void;
}) {
  const [meters, setMeters] = useState("");
  // Wyjście z kalibracji czyści pole — w renderze, nie w efekcie (react-hooks/set-state-in-effect).
  if (mode !== "calibrate" && meters !== "") setMeters("");
  const value = parseDecimal(meters);
  const err = calDraft.length === 2 && meters ? calibrationError(calDraft[0], calDraft[1], value) : null;

  if (mode === "calibrate") {
    return (
      <section className={planSection} aria-label="Ustawianie skali" data-testid="plan-scale">
        <h3 className={planHeading}>Ustaw skalę</h3>
        <p className="text-sm">
          {calDraft.length === 0 && "Stuknij początek odcinka o znanej długości (np. wymiar ściany na planie)."}
          {calDraft.length === 1 && "Stuknij koniec tego odcinka."}
          {calDraft.length === 2 && `Odcinek ma ${fmt(distance(calDraft[0], calDraft[1]), 0)} px. Wpisz jego prawdziwą długość.`}
        </p>
        {calDraft.length === 2 && (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (!err && Number.isFinite(value)) onSave(value); }}>
            <Field label="Długość w metrach" unit="m" error={err === "short" ? "Odcinek jest za krótki — wybierz dłuższy wymiar (co najmniej 10 px)." : err ? "Wpisz długość większą od zera, np. 4,20." : null}>
              {(p) => <Input {...p} value={meters} onChange={(e) => setMeters(e.target.value)} inputMode="decimal" autoFocus placeholder="np. 4,20" className={cn("coarse:h-11", "font-mono tabular-nums", p.className)} />}
            </Field>
            <Button type="submit" disabled={!Number.isFinite(value) || !!err} className="pressable w-full coarse:h-11">Zapisz skalę</Button>
          </form>
        )}
        <Button type="button" variant="outline" onClick={onCancel} className="pressable w-full coarse:h-11">Anuluj</Button>
      </section>
    );
  }
  return (
    <section className={planSection} aria-label="Skala" data-testid="plan-scale">
      <h3 className={planHeading}>Skala</h3>
      {mpp === null ? (
        <p className="text-sm text-muted-foreground">Bez skali długości są w pikselach — ustaw ją z jednego znanego wymiaru.</p>
      ) : (
        <p className="text-sm"><span className="font-mono tabular-nums">1 m = {fmt(1 / mpp, 1)} px</span><span className="text-muted-foreground"> · z odcinka {fmt(calibration!.meters, 3)} m</span></p>
      )}
      {drawingScale && onUseDrawingScale && (
        <div className="flex items-center gap-2 rounded-field border border-primary/30 bg-primary/5 px-3 py-2" data-testid="plan-scale-drawing">
          <p className="min-w-0 flex-1 text-sm">Na rysunku: <span className="font-mono tabular-nums">1:{drawingScale}</span><span className="block ui-hint">Sprawdź na jednym wymiarze po użyciu.</span></p>
          <Button type="button" variant={mpp === null ? "default" : "outline"} onClick={onUseDrawingScale} className="pressable shrink-0 coarse:h-11">Użyj 1:{drawingScale}</Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="button" variant={mpp === null && !drawingScale ? "default" : "outline"} onClick={onStart} className="pressable flex-1 coarse:h-11">{mpp === null ? "Ustaw skalę" : "Zmień skalę"}</Button>
        {mpp !== null && <Button type="button" variant="ghost" onClick={onClear} className="pressable coarse:h-11">Usuń</Button>}
      </div>
    </section>
  );
}

/** Rysowanie trasy: instalacja nowej trasy, długość szkicu, cofnij punkt, zakończ. */
export function DraftSection({ draft, mpp, system, onSystem, cable, onCable, snap, onSnap, onUndoPoint, onFinish, onCancel }: {
  draft: readonly number[];
  mpp: number | null;
  system: SystemType;
  onSystem: (s: SystemType) => void;
  cable: string;
  onCable: (cable: string) => void;
  snap: boolean;
  onSnap: (on: boolean) => void;
  onUndoPoint: () => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const n = draft.length / 2;
  const m = measureRoute({ pts: draft, verified: true }, mpp);
  return (
    <section className={planSection} aria-label="Nowa trasa" data-testid="plan-draft-panel">
      <h3 className={planHeading}>Nowa trasa</h3>
      <p className="text-sm">
        {n === 0 ? `Stuknij początek ${isElectricSystem(system) ? "przewodu" : "rury"} na planie, potem kolejne załamania.` : <>Punkty: <span className="font-mono tabular-nums">{n}</span>{n >= 2 && <> · <span className="font-mono tabular-nums" data-testid="plan-draft-length">{lengthLabel(m)}</span></>}</>}
      </p>
      <Field label="Instalacja">{(p) => <SystemSelect {...p} value={system} onChange={onSystem} />}</Field>
      {isElectricSystem(system) && <CableField value={cable} onCommit={onCable} />}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={snap} onCheckedChange={(v) => onSnap(v === true)} />
        Prosto (co 45°)
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={onUndoPoint} disabled={n === 0} className="pressable coarse:h-11">Cofnij punkt</Button>
        <Button type="button" onClick={onFinish} disabled={n < 2} className="pressable coarse:h-11">Zakończ trasę</Button>
      </div>
      <Button type="button" variant="ghost" onClick={onCancel} className="pressable w-full coarse:h-11">Anuluj rysowanie</Button>
      <p className="ui-hint coarse:hidden">Klawiatura: spacja dodaje punkt w celowniku, Backspace cofa punkt, Enter kończy, Esc anuluje.</p>
    </section>
  );
}

/** Właściwości zaznaczonej trasy: instalacja, średnica, szacunek, zatwierdzenie, opis, usunięcie. */
export function RouteSection({ route, mpp, onChange, onDelete, suggestions, onFocusText, vertex, onInsertPoint, onDeletePoint }: {
  route: PipeRoute;
  mpp: number | null;
  onChange: (r: PipeRoute) => void;
  onDelete: () => void;
  /** Opisy ze średnicą przy tej trasie (`suggestDiameters`) — przypisanie dopiero po „Przypisz”. */
  suggestions: readonly DiameterSuggestion[];
  onFocusText: (id: string | null) => void;
  /** Wybrany punkt trasy (po stuknięciu albo przeciągnięciu uchwytu) — wstawianie i usuwanie punktów (P4). */
  vertex?: number | null;
  onInsertPoint?: () => void;
  onDeletePoint?: () => void;
}) {
  const [diameter, setDiameter] = useState(route.diameterMm ? String(route.diameterMm).replace(".", ",") : "");
  const [label, setLabel] = useState(route.label ?? "");
  const routeKey = `${route.id}|${route.diameterMm ?? ""}|${route.label ?? ""}`;
  // Inna trasa albo zmiana z zewnątrz odświeża pola. Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [shownRoute, setShownRoute] = useState(routeKey);
  if (shownRoute !== routeKey) {
    setShownRoute(routeKey);
    setDiameter(route.diameterMm ? String(route.diameterMm).replace(".", ",") : "");
    setLabel(route.label ?? "");
  }
  const m = measureRoute(route, mpp);
  const d = parseDecimal(diameter);
  const badDiameter = diameter.trim() !== "" && cleanDiameter(d) === undefined;

  function commitDiameter() {
    if (badDiameter) return;
    const next = diameter.trim() === "" ? undefined : cleanDiameter(d);
    if (next === route.diameterMm) return;
    const { diameterMm: _d, ...rest } = route;
    onChange(next === undefined ? rest : { ...rest, diameterMm: next });
  }
  function commitLabel() {
    const next = label.trim().slice(0, PLAN_LABEL_MAX);
    if (next === (route.label ?? "")) return;
    const { label: _l, ...rest } = route;
    onChange(next ? { ...rest, label: next } : rest);
  }

  return (
    <section className={planSection} aria-label="Zaznaczona trasa" data-testid="plan-route-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 className={planHeading}>Trasa</h3>
        <span className="font-mono text-sm tabular-nums" data-testid="plan-route-length">{lengthLabel(m)}</span>
      </div>
      <p className="ui-hint">{route.pts.length / 2} punktów · {Math.round(polylineLength(route.pts))} px. Przeciągnij biały punkt, żeby poprawić przebieg.</p>
      <Field label="Instalacja">{(p) => <SystemSelect {...p} value={route.system} onChange={(system) => onChange({ ...route, system })} />}</Field>
      {isElectricSystem(route.system) ? (
        <CableField key={route.id} value={route.cable ?? ""} onCommit={(cable) => { const { cable: _c, ...rest } = route; onChange(cable ? { ...rest, cable } : rest); }} />
      ) : <>
      <Field label="Średnica (mm)" error={badDiameter ? "Wpisz średnicę od 6 do 1000 mm." : null}>
        {(p) => <Input {...p} value={diameter} onChange={(e) => setDiameter(e.target.value)} onBlur={commitDiameter} onKeyDown={(e) => { if (e.key === "Enter") commitDiameter(); }}
          inputMode="decimal" list="plan-diameters" placeholder="np. 16" className={cn("coarse:h-11", "font-mono tabular-nums")} />}
      </Field>
      <datalist id="plan-diameters">{COMMON_DIAMETERS.map((v) => <option key={v} value={v} />)}</datalist>
      {suggestions.length > 0 && (
        <div className="space-y-1" data-testid="plan-diameter-suggestions">
          <p className="ui-hint">Z opisów przy trasie:</p>
          {suggestions.map((s) => (
            <div key={s.textId} className="flex items-center gap-2 text-sm" onMouseEnter={() => onFocusText(s.textId)} onMouseLeave={() => onFocusText(null)}>
              <span className="min-w-0 flex-1 truncate"><span className="font-mono">{s.text}</span> <span className="text-xs text-muted-foreground">· {Math.round(s.distance)} px od trasy</span></span>
              <Button type="button" variant="outline" disabled={route.diameterMm === s.mm} onClick={() => onChange({ ...route, diameterMm: s.mm })} className="pressable h-9 px-2.5 coarse:h-11">
                {route.diameterMm === s.mm ? "Przypisano" : `Przypisz Ø${String(s.mm).replace(".", ",")}`}
              </Button>
            </div>
          ))}
        </div>
      )}
      </>}
      <Field label="Opis">
        {(p) => <Input {...p} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={commitLabel} onKeyDown={(e) => { if (e.key === "Enter") commitLabel(); }} maxLength={PLAN_LABEL_MAX} placeholder={isElectricSystem(route.system) ? "np. gniazda w kuchni" : "np. podejście do umywalki"} className="coarse:h-11" />}
      </Field>
      <label className="flex items-center gap-2 text-sm coarse:min-h-12">
        <Checkbox checked={route.verified} onCheckedChange={(v) => onChange({ ...route, verified: v === true })} />
        Zatwierdzona
      </label>
      <label className="flex items-center gap-2 text-sm coarse:min-h-12">
        <Checkbox checked={!!route.estimate} onCheckedChange={(v) => { const { estimate: _e, ...rest } = route; onChange(v === true ? { ...rest, estimate: true } : rest); }} />
        Długość szacunkowa
      </label>
      {vertex != null && onInsertPoint && onDeletePoint && (
        <div className="space-y-1" data-testid="plan-route-vertex">
          <p className="text-sm">Punkt <span className="font-mono tabular-nums">{vertex + 1}</span> z <span className="font-mono tabular-nums">{route.pts.length / 2}</span></p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={onInsertPoint} className="pressable coarse:h-11">Wstaw punkt obok</Button>
            <Button type="button" variant="outline" onClick={onDeletePoint} disabled={route.pts.length <= 4} className="pressable coarse:h-11">Usuń punkt</Button>
          </div>
        </div>
      )}
      <Button type="button" variant="outline" onClick={onDelete} className="pressable w-full text-destructive-ink coarse:h-11"><Trash className="mr-1.5 size-4" aria-hidden />Usuń trasę</Button>
    </section>
  );
}

/** Lista tras analizy: kolor instalacji, średnica, długość; stuknięcie zaznacza trasę na planie. */
export function RoutesList({ routes, mpp, selectedId, onSelect }: { routes: readonly PipeRoute[]; mpp: number | null; selectedId: string | null; onSelect: (id: string) => void }) {
  const trades = usePlanTrades();
  return (
    <section className={planSection} aria-label="Trasy" data-testid="plan-routes">
      <h3 className={planHeading}>Trasy ({routes.length})</h3>
      {routes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Brak tras. Wybierz „Trasa” i stukaj kolejne punkty {trades[0] === "elektryk" ? "przewodu" : "rury"} na planie.</p>
      ) : (
        <ul className="space-y-0.5">
          {routes.map((r, i) => (
            <li key={r.id}>
              <button type="button" onClick={() => onSelect(r.id)} aria-pressed={r.id === selectedId}
                className={cn("flex min-h-10 w-full items-center gap-2 rounded-control px-2 text-left text-sm hover:bg-muted outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11", r.id === selectedId && "bg-muted")}>
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: SYSTEM_META[r.system].color }} />
                <span className="min-w-0 flex-1 truncate">{r.label || `${SYSTEM_META[r.system].short} ${i + 1}`}{r.diameterMm ? ` · Ø${String(r.diameterMm).replace(".", ",")}` : ""}{r.cable ? ` · ${shortCable(r.cable)}` : ""}</span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{lengthLabel(measureRoute(r, mpp)).replace(" (bez skali)", "")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
