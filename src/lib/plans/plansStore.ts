import { useCallback, useSyncExternalStore } from "react";
import { yjsStore } from "@/lib/yjsStore";
import { PLAN_PROJECTS_MAX, type AnalysisProject, type PlanAlign, type SymbolType, PlanCalibration, PlanColor, PlanImage, PlanPrices, PlanSource } from "./model";
import { createYPlans, type EntityKind, type PlanData, type PlanEntries } from "./yPlans";

/** Analizy planów żyją w dokumencie Yjs notatek (`yPlans.ts`); widoki zmieniają je tylko akcjami poniżej. */
const yPlans = createYPlans(yjsStore.doc);

export const newPlanId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export function usePlans(): PlanData[] {
  return useSyncExternalStore(yPlans.subscribe, yPlans.list);
}

export function usePlan(pid: string | null): PlanData | null {
  const get = useCallback(() => (pid ? yPlans.get(pid) : null), [pid]);
  return useSyncExternalStore(yPlans.subscribe, get);
}

/** Czy jest miejsce na nową analizę — sprawdzane przed kosztownym importem PDF. */
export const canCreatePlan = () => yPlans.list().length < PLAN_PROJECTS_MAX;
/** Ile analiz jeszcze się zmieści (PL3: wszystkie strony PDF naraz). */
export const freePlanSlots = () => Math.max(0, PLAN_PROJECTS_MAX - yPlans.list().length);

/** Nowa analiza z zaimportowanego obrazu (i źródła PDF, P3); `null` = limit analiz. */
export function createPlan(name: string, image: PlanImage, work?: PlanImage, opts: { siteId?: string; source?: PlanSource; now?: number; series?: string; rev?: number } = {}): AnalysisProject | null {
  const { siteId, source, now = Date.now(), series, rev } = opts;
  const project: AnalysisProject = {
    id: newPlanId("plan"),
    name,
    ...(siteId ? { siteId } : {}),
    ...(series && rev ? { series, rev } : {}),
    image,
    ...(work ? { work } : {}),
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
  return yPlans.createProject(project, source) ? project : null;
}

export const renamePlan = (pid: string, name: string) => yPlans.updateProject(pid, { name });
/** Pierwsza analiza serii dostaje numer 1, gdy powstaje jej druga wersja (P7). */
export const setPlanSeries = (pid: string, series: string, rev: number) => yPlans.updateProject(pid, { series, rev });
export const setPlanColors = (pid: string, list: PlanColor[]) => yPlans.setColors(pid, list);
/** P1 planu rozwoju: ceny jednostkowe zestawienia, zapas na docinki, budowa analizy. */
export const setPlanPrices = (pid: string, prices: PlanPrices) => yPlans.setPrices(pid, prices);
export const setPlanWaste = (pid: string, wastePct: number) => yPlans.updateProject(pid, { wastePct });
export const pinPlanSite = (pid: string, siteId: string) => yPlans.updateProject(pid, { siteId });
export const setPlanCalibration = (pid: string, cal: PlanCalibration | null) => yPlans.setCalibration(pid, cal);
export const setPlanLayers = (pid: string, hidden: string[] | null) => yPlans.setLayers(pid, hidden);
export const setPlanAlign = (pid: string, align: PlanAlign | null) => yPlans.setAlign(pid, align);
export const setPlanBlocks = (pid: string, blocks: Record<string, SymbolType> | null) => yPlans.setBlocks(pid, blocks);
export const removePlan = (pid: string) => yPlans.removeProject(pid);
export const restorePlan = (entries: PlanEntries) => yPlans.restore(entries);
export const savePlanEntity = yPlans.save;
export const removePlanEntity = <K extends EntityKind>(kind: K, pid: string, id: string) => yPlans.remove(kind, pid, id);

/** „Cofnij”/„Ponów” w edytorze: stan przycisków i akcje. */
const undoSnapshot = { undo: false, redo: false };
let undoState = undoSnapshot;
yPlans.history.subscribe(() => { undoState = { undo: yPlans.history.canUndo(), redo: yPlans.history.canRedo() }; });
export function usePlansUndo(): { undo: boolean; redo: boolean } {
  return useSyncExternalStore(yPlans.history.subscribe, () => undoState);
}
export const undoPlans = () => yPlans.history.undo();
export const redoPlans = () => yPlans.history.redo();
export const clearPlansUndo = () => yPlans.history.clear();
export const stopPlansCapture = () => yPlans.history.stop();

export const plansDump = () => yPlans.dump();
export const mergePlansDump = (raw: unknown) => yPlans.mergeDump(raw);
