import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PLAN_ROUTES_MAX, PLAN_SYMBOLS_MAX, isElectricSystem, type DetectedSymbol, type DetectedText, type DxfSource, type PipeRoute, type SymbolType, type SystemType } from "@/lib/plans/model";
import { newPlanId, savePlanEntity, setPlanBlocks, stopPlansCapture } from "@/lib/plans/plansStore";
import { suggestDiameters } from "@/lib/plans/assign";
import { SYMBOL_META, symbolTypesFor, systemsFor } from "@/lib/plans/systems";
import { blockCounts, chainSegments } from "@/lib/plans/vectorRoutes";
import type { DxfResult } from "@/lib/plans/dxf/parse";
import type { PageTextItem } from "@/lib/plans/pdf/pdfClient";
import { SystemSelect } from "./PlanPanel";
import { usePlanTrades } from "./planTrades";
import { planHeading, planSection } from "./planUi";

/** Odległość symbolu tego samego rodzaju, poniżej której wstawienie bloku uznajemy za już oznaczone (px obrazu). */
const SAME_SYMBOL_PX = 3;

/**
 * „Z rysunku” (plan końcowy P8, analizy z DXF): „Trasy z warstwy” — linie wybranej warstwy łączone w trasy do
 * weryfikacji (`source: "auto"`, `verified: false`) ze średnicą z najbliższego opisu; „Bloki → symbole” — wstawienia
 * bloków jako symbole według mapowania nazw zapisanego w analizie (`b␁pid`). Dalej działa zwykłe zestawienie.
 */
export function DrawingToolsSection({ pid, dxf, source, imageW, routes, symbols, texts, blockMap }: {
  pid: string;
  dxf: DxfResult;
  source: DxfSource;
  imageW: number;
  routes: readonly PipeRoute[];
  symbols: readonly DetectedSymbol[];
  /** Teksty rysunku (piksele obrazu) do średnic tras. */
  texts: readonly PageTextItem[];
  blockMap: Record<string, SymbolType> | null;
}) {
  const layers = useMemo(() => dxf.layers.map((l, i) => ({ ...l, i })).filter((l) => l.count > 0), [dxf]);
  const trades = usePlanTrades();
  const [layer, setLayer] = useState(() => String(layers.find((l) => (trades[0] === "elektryk" ? /elek|gniaz|o[sś]w|kabl|przew/i : /zw|cw|wod|ko|co|kan/i).test(l.name))?.i ?? layers[0]?.i ?? ""));
  const [chosen, setSystem] = useState<SystemType | null>(null);
  const system = chosen ?? systemsFor(trades)[0];
  const blocks = useMemo(() => blockCounts(dxf.inserts), [dxf]);
  const k = imageW / source.w, H = dxf.maxY - dxf.minY;

  const routesFromLayer = () => {
    const segs = dxf.segs[Number(layer)];
    if (!segs?.length) return;
    const px = new Float32Array(segs.length);
    for (let i = 0; i < segs.length; i += 2) { px[i] = segs[i] * k; px[i + 1] = (H - segs[i + 1]) * k; }
    const lines = chainSegments(px, 0.5, imageW * 0.01);
    const room = PLAN_ROUTES_MAX - routes.length;
    const pseudo: DetectedText[] = texts.map((t, i) => ({ id: `dxf-${i}`, raw: t.str, text: t.str, box: t.box, confidence: 1, verified: true, at: 0 }));
    const near = Math.max(40, imageW * 0.03);
    stopPlansCapture();
    let made = 0;
    for (const pts of lines.slice(0, Math.max(0, room))) {
      const d = isElectricSystem(system) ? undefined : suggestDiameters({ pts }, pseudo, near, 1)[0];
      const route: PipeRoute = { id: newPlanId("route"), system, pts, source: "auto", verified: false, at: Date.now(), ...(d ? { diameterMm: d.mm } : {}) };
      if (savePlanEntity("r", pid, route)) made++;
    }
    if (made === 0) toast.error(room <= 0 ? "Limit 500 tras w analizie" : "Na tej warstwie nie ma linii do tras");
    else toast.success(`Trasy z warstwy: ${made} do weryfikacji${lines.length > made ? ` (${lines.length - made} pominięto — limit)` : ""}`);
  };

  const mapped = blocks.filter((b) => blockMap?.[b.name]);
  const placeSymbols = () => {
    stopPlansCapture();
    let made = 0, room = PLAN_SYMBOLS_MAX - symbols.length;
    const placed = [...symbols];
    for (const ins of dxf.inserts) {
      const type = blockMap?.[ins.name];
      if (!type || room <= 0) continue;
      const x = Math.round((ins.x - dxf.minX) * k * 10) / 10, y = Math.round((dxf.maxY - ins.y) * k * 10) / 10;
      if (placed.some((s) => s.type === type && Math.hypot(s.x - x, s.y - y) < SAME_SYMBOL_PX)) continue;
      const sym: DetectedSymbol = { id: newPlanId("sym"), type, x, y, manual: false, verified: false, at: Date.now() };
      if (savePlanEntity("s", pid, sym)) { placed.push(sym); made++; room--; }
    }
    if (made) toast.success(`Wstawiono symbole: ${made} do weryfikacji`);
    else toast.message("Wszystkie wstawienia bloków są już oznaczone");
  };

  return (
    <section className={planSection} aria-label="Z rysunku" data-testid="plan-drawing-tools">
      <h3 className={planHeading}>Z rysunku</h3>
      {layers.length > 0 && (
        <div className="space-y-2">
          <Field label="Trasy z warstwy">
            {(p) => (
              <Select {...p} value={layer} onChange={(e) => setLayer(e.target.value)} className="w-full">
                {layers.map((l) => <option key={l.i} value={l.i}>{l.name} ({l.count})</option>)}
              </Select>
            )}
          </Field>
          <Field label="Instalacja tras">{(p) => <SystemSelect {...p} value={system} onChange={setSystem} />}</Field>
          <Button type="button" variant="outline" onClick={routesFromLayer} className="pressable w-full coarse:h-11">Utwórz trasy z warstwy</Button>
        </div>
      )}
      {blocks.length > 0 && (
        <div className="space-y-2 pt-1" data-testid="plan-blocks">
          <h4 className="text-xs font-semibold text-muted-foreground">Bloki → symbole</h4>
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {blocks.slice(0, 100).map((b) => (
              <li key={b.name} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{b.name} <span className="font-mono text-xs tabular-nums text-muted-foreground">×{b.count}</span></span>
                <Select aria-label={`Symbol dla bloku ${b.name}`} value={blockMap?.[b.name] ?? ""} className="w-36 shrink-0"
                  onChange={(e) => {
                    const next = { ...(blockMap ?? {}) };
                    if (e.target.value) next[b.name] = e.target.value as SymbolType; else delete next[b.name];
                    stopPlansCapture();
                    setPlanBlocks(pid, next);
                  }}>
                  <option value="">Pomiń</option>
                  {symbolTypesFor(trades, blockMap?.[b.name]).map((t) => <option key={t} value={t}>{SYMBOL_META[t].label}</option>)}
                </Select>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" onClick={placeSymbols} disabled={mapped.length === 0} className="pressable w-full coarse:h-11">
            Wstaw symbole ({mapped.reduce((s, b) => s + b.count, 0)})
          </Button>
        </div>
      )}
    </section>
  );
}
