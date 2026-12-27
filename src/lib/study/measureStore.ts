import { useCallback, useMemo, useSyncExternalStore } from "react";
import { yjsStore } from "@/lib/yjsStore";
import { orderPatches } from "./board";
import { copyCircuitName, suggestHead, type CircuitTest, type MeasureHead, type MeasureImport, type SiteMeasure } from "./measure";
import { createYMeasure, type RemovedCircuit, type RemovedProtocol } from "./yMeasure";

/** Pomiary instalacji żyją w dokumencie Yjs notatek (`yMeasure.ts`); widoki zmieniają je tylko akcjami poniżej. */
const yMeasure = createYMeasure(yjsStore.doc);

export function useSiteMeasure(site: string): SiteMeasure {
  const get = useCallback(() => yMeasure.get(site), [site]);
  return useSyncExternalStore(yMeasure.subscribe, get);
}

export const getSiteMeasure = (site: string) => yMeasure.get(site);

/** Osoba, uprawnienia i miernik z ostatnich pomiarów na innych budowach, do pustych pól tej. */
export function useHeadSuggestion(site: string): ReturnType<typeof suggestHead> {
  const all = useSyncExternalStore(yMeasure.subscribe, yMeasure.all);
  return useMemo(() => suggestHead(all, site), [all, site]);
}

const newId = () => `obw-${crypto.randomUUID()}`;

/** Nowy obwód na końcu listy; `null` = limit albo pusta nazwa. */
export function addCircuit(site: string, name: string, now: number = Date.now()): CircuitTest | null {
  const last = yMeasure.get(site).circuits.at(-1);
  // Zegar drugiego telefonu bywa do przodu — nowy obwód i tak ma stanąć na końcu.
  const circuit: CircuitTest = { id: newId(), order: Math.max(now, (last?.order ?? 0) + 1), name };
  return yMeasure.saveCircuits(site, [circuit]) === 1 ? circuit : null;
}

/** Kopia obwodu tuż pod oryginałem: nazwa z kolejnym numerem, zabezpieczenie, przewód i RCD. Wyniki pokazuje miernik, więc się nie kopiują. */
export function copyCircuit(site: string, id: string): CircuitTest | null {
  const { circuits } = yMeasure.get(site);
  const i = circuits.findIndex((c) => c.id === id);
  if (i < 0) return null;
  const src = circuits[i], next = circuits[i + 1];
  const copy: CircuitTest = {
    id: newId(),
    order: next ? (src.order + next.order) / 2 : src.order + 1,
    name: copyCircuitName(src.name, circuits.map((c) => c.name)),
    protection: src.protection, cable: src.cable, rcdGroup: src.rcdGroup, rcdType: src.rcdType,
  };
  return yMeasure.saveCircuits(site, [copy]) === 1 ? copy : null;
}

/** Przestawia obwód na miejsce `to` (od zera); `false` = nic do zmiany. */
export function moveCircuit(site: string, id: string, to: number): boolean {
  const { circuits } = yMeasure.get(site);
  const patches = new Map(orderPatches(circuits, id, to).map((p) => [p.id, p.order]));
  if (patches.size === 0) return false;
  return yMeasure.saveCircuits(site, circuits.filter((c) => patches.has(c.id)).map((c) => ({ ...c, order: patches.get(c.id)! }))) > 0;
}

export const saveCircuits = (site: string, list: readonly CircuitTest[]) => yMeasure.saveCircuits(site, list);
export const patchCircuit = (site: string, id: string, patch: Partial<Omit<CircuitTest, "id">>) => yMeasure.patchCircuit(site, id, patch);
export const removeCircuit = (site: string, id: string) => yMeasure.removeCircuit(site, id);
export const restoreCircuit = (site: string, removed: RemovedCircuit) => yMeasure.restoreCircuit(site, removed);
export const patchMeasureHead = (site: string, patch: Partial<MeasureHead>) => yMeasure.patchHead(site, patch);
export const resetProtocol = (site: string) => yMeasure.resetProtocol(site);
export const restoreProtocol = (removed: RemovedProtocol) => yMeasure.restoreProtocol(removed);

/** Pomiary z paczki `.budowa` po `planMeasureImport`. */
export function applyMeasureImport(site: string, plan: Pick<MeasureImport, "circuits" | "head">): void {
  if (plan.circuits.length > 0) yMeasure.saveCircuits(site, plan.circuits);
  if (Object.keys(plan.head).length > 0) yMeasure.patchHead(site, plan.head);
}

export const siteMeasureDump = () => yMeasure.dump();
export const mergeSiteMeasureDump = (raw: unknown) => yMeasure.mergeDump(raw);
