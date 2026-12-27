import { useState } from "react";
import { toast } from "sonner";
import { proposeFittings, type FittingProposal } from "@/lib/plans/fittings";
import { isElectricSymbol, type DetectedSymbol, type PipeRoute, type PlanPoint, type SymbolType, type SystemType } from "@/lib/plans/model";
import { symbolTypesFor } from "@/lib/plans/systems";
import { newPlanId, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import { usePlanTrades } from "../planTrades";
import { removeWithUndo } from "./removeWithUndo";

export type FittingDraft = FittingProposal & { id: string };

/**
 * Narzędzie „Symbol” (faza 6): rodzaj i instalacja nowego symbolu, postawienie stuknięciem, usuwanie
 * z „Cofnij” oraz propozycje kolan i trójników z załamań tras (do sprawdzenia, poza analizą do „Dodaj”).
 */
export function useSymbolTool(pid: string) {
  const trades = usePlanTrades();
  const [chosen, setType] = useState<SymbolType | null>(null);
  const type = chosen ?? symbolTypesFor(trades)[0];
  const [system, setSystem] = useState<SystemType | undefined>(undefined);
  const [fittings, setFittings] = useState<FittingDraft[]>([]);

  const place = (p: PlanPoint) => {
    const s: DetectedSymbol = { id: newPlanId("sym"), type, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, ...(system && !isElectricSymbol(type) ? { system } : {}), manual: true, verified: true, at: Date.now() };
    stopPlansCapture();
    if (!savePlanEntity("s", pid, s)) toast.error("Nie udało się dodać symbolu (limit 1000 w analizie)");
  };

  const remove = (id: string) => removeWithUndo("s", pid, id, "Usunięto symbol");

  /** `tolerance` — promień łączenia końców tras w pikselach planu (zależy od powiększenia). */
  const propose = (routes: readonly PipeRoute[], symbols: readonly DetectedSymbol[], tolerance: number) => {
    const found = proposeFittings(routes, symbols, tolerance);
    setFittings(found.map((f) => ({ ...f, id: newPlanId("sym") })));
    if (!found.length) toast("Brak nowych kolan ani trójników — trasy są proste albo symbole już stoją");
  };

  const addFittings = (list: readonly FittingDraft[]) => {
    stopPlansCapture();
    for (const f of list) savePlanEntity("s", pid, { id: f.id, type: f.type, x: f.x, y: f.y, system: f.system, confidence: f.confidence, manual: false, verified: false, at: Date.now() });
    setFittings((cur) => cur.filter((x) => !list.includes(x)));
  };

  const rejectFitting = (id: string) => setFittings((l) => l.filter((f) => f.id !== id));

  return { type, setType, system, setSystem, place, remove, fittings, propose, addFittings, rejectFitting };
}
