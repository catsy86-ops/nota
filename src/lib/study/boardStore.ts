import { yjsStore } from "@/lib/yjsStore";
import { circuitsFromPoints } from "./board";
import type { CircuitTest, RcdType } from "./measure";
import { addCircuit, getSiteMeasure, patchCircuit, removeCircuit, saveCircuits } from "./measureStore";
import type { WaterPoint } from "./points";
import { getSitePoints, savePoint } from "./pointsStore";

/** Akcje rozdzielnicy na dwóch mapach naraz: obwodach (`studyMeasure`) i punktach (`studyPoints`). */

/** Obwód punktu na jego bieżącej wartości; `undefined` = bez obwodu. */
export function setPointCircuit(site: string, pointId: string, circuit: string | undefined): void {
  const p = getSitePoints(site).points.find((x) => x.id === pointId);
  if (!p) return;
  const { circuit: _old, ...rest } = p;
  savePoint(site, circuit ? { ...rest, circuit } : rest);
}

export interface BuiltBoard { created: CircuitTest[]; before: Pick<WaterPoint, "id" | "circuit">[] }

/** Zakłada obwody z punktów bez obwodu i wpina w nie punkty, jednym zapisem. `null` = nie ma z czego. */
export function buildCircuitsFromPoints(site: string): BuiltBoard | null {
  const { rooms, points } = getSitePoints(site);
  const draft = circuitsFromPoints(rooms, points, getSiteMeasure(site).circuits);
  const created: CircuitTest[] = [];
  const wired: string[] = [];
  const last = getSiteMeasure(site).circuits.at(-1)?.order ?? 0;
  const start = Math.max(Date.now(), last + 1);
  yjsStore.doc.transact(() => {
    const wire = (ids: readonly string[], circuit: string) => ids.forEach((id) => { setPointCircuit(site, id, circuit); wired.push(id); });
    draft.create.forEach((d, i) => {
      // Migawka obwodów odświeża się dopiero po transakcji, więc kolejność podajemy sami.
      const c = addCircuit(site, d.name, start + i);
      if (c) { created.push(c); wire(d.points, c.id); }
    });
    for (const a of draft.attach) wire(a.points, a.circuit);
  });
  if (wired.length === 0) return null;
  const prev = new Map(points.map((p) => [p.id, p.circuit]));
  return { created, before: wired.map((id) => ({ id, circuit: prev.get(id) })) };
}

/** „Cofnij” dla `buildCircuitsFromPoints`; punkty zmienione w międzyczasie zachowują resztę swoich pól. */
export function undoBuiltCircuits(site: string, built: BuiltBoard): void {
  yjsStore.doc.transact(() => {
    for (const p of built.before) setPointCircuit(site, p.id, p.circuit);
    for (const c of built.created) removeCircuit(site, c.id);
  });
}

/**
 * Grupa RCD obwodu. Grupa to jeden aparat, więc typ jest wspólny: obwód przejmuje typ grupy, a gdy grupa go nie ma,
 * dostaje ona typ wpisany przy obwodzie bez grupy. Typ poprzedniego wyłącznika za obwodem nie idzie, chyba że był w grupie
 * sam: wtedy to zmiana nazwy tego samego aparatu.
 */
export function setRcdGroup(site: string, id: string, raw: string): void {
  const rcdGroup = raw.trim();
  const { circuits } = getSiteMeasure(site);
  const own = circuits.find((c) => c.id === id);
  if (!own || (own.rcdGroup ?? "") === rcdGroup) return;
  const mates = rcdGroup ? circuits.filter((c) => c.id !== id && c.rcdGroup === rcdGroup) : [];
  if (mates.length === 0) {
    const leaves = own.rcdGroup && circuits.some((c) => c.id !== id && c.rcdGroup === own.rcdGroup);
    patchCircuit(site, id, { rcdGroup, ...(leaves ? { rcdType: undefined } : {}) });
    return;
  }
  const rcdType = mates.find((c) => c.rcdType)?.rcdType ?? (own.rcdGroup ? undefined : own.rcdType);
  saveCircuits(site, [{ ...own, rcdGroup }, ...mates].filter((c) => c.id === id || c.rcdType !== rcdType).map((c) => ({ ...c, rcdType })));
}

/** Typ RCD: w grupie zmienia się na wszystkich jej obwodach. */
export function setRcdType(site: string, id: string, rcdType: RcdType | undefined): void {
  const { circuits } = getSiteMeasure(site);
  const group = circuits.find((c) => c.id === id)?.rcdGroup;
  saveCircuits(site, circuits.filter((c) => c.id === id || (group !== undefined && c.rcdGroup === group)).map((c) => ({ ...c, rcdType })));
}
