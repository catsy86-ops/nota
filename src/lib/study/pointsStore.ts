import { useCallback, useSyncExternalStore } from "react";
import { currentAuthor } from "./companyPrefs";
import { yjsStore } from "@/lib/yjsStore";
import { newPoint, pointType, roomTemplate, toggleStep, withFrozenRate, type Room, type WaterPoint } from "./points";
import { pointRateFor } from "./billing";
import { getSiteBilling } from "./billingStore";
import { createYPoints, type SitePoints } from "./yPoints";

/** Punkty w pomieszczeniach żyją w dokumencie Yjs notatek (`yPoints.ts`); widoki zmieniają je tylko akcjami poniżej. */
const yPoints = createYPoints(yjsStore.doc);

const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export function useSitePoints(site: string): SitePoints {
  const get = useCallback(() => yPoints.get(site), [site]);
  return useSyncExternalStore(yPoints.subscribe, get);
}

export const getSitePoints = (site: string) => yPoints.get(site);

/**
 * Nowe pomieszczenie; z szablonu dostaje jego punkty. Nazwa z szablonu dostaje numer, gdy już jest („Łazienka 2”).
 * `types` (wzorzec budowy, R4.4) zastępuje rodzaje z szablonu — pokój i punkty idą w jednej transakcji.
 */
export function addRoom(site: string, name: string, templateId?: string, types?: readonly string[], at: number = Date.now()): Room | null {
  const cur = yPoints.get(site);
  const tpl = roomTemplate(templateId);
  let finalName = name.trim() || tpl?.name || "";
  if (tpl && !name.trim()) {
    const taken = new Set(cur.rooms.map((r) => r.name));
    for (let n = 2; taken.has(finalName); n++) finalName = `${tpl.name} ${n}`;
  }
  const order = at;
  const room: Room = { id: id("room"), name: finalName, order };
  const points = (types ?? tpl?.types ?? []).map((t, i) => newPoint(id("pt"), room.id, t, order + i));
  return yPoints.addRoom(site, room, points) ? room : null;
}

export const renameRoom = (site: string, roomId: string, name: string) => yPoints.patchRoom(site, roomId, { name });
/** „Bez przewodów” przy ścianie (E7): zdjęcie przed zakryciem niepotrzebne. */
export function setWallNoRoutes(site: string, roomId: string, wall: string, on: boolean): void {
  const cur = yPoints.get(site).rooms.find((r) => r.id === roomId)?.noRoutes ?? [];
  setNoRoutes(site, roomId, on ? [...cur, wall] : cur.filter((w) => w !== wall));
}
export const setNoRoutes = (site: string, roomId: string, walls: string[]) => yPoints.patchRoom(site, roomId, { noRoutes: walls });
export const removeRoom = (site: string, roomId: string) => yPoints.removeRoom(site, roomId);
export const restoreRoom = (site: string, removed: { room: Room; points: WaterPoint[] }) => yPoints.addRoom(site, removed.room, removed.points);

export function addPoint(site: string, roomId: string, typeId: string): WaterPoint | null {
  // Za ostatnim także w tej samej milisekundzie; inaczej kolejność rozstrzyga losowe id.
  const last = Math.max(0, ...yPoints.get(site).points.filter((x) => x.room === roomId).map((x) => x.order + 1));
  const p = newPoint(id("pt"), roomId, pointType(typeId).id, Math.max(Date.now(), last));
  return yPoints.savePoint(site, p) ? p : null;
}

export const savePoint = (site: string, point: WaterPoint) => yPoints.savePoint(site, point);
export const removePoint = (site: string, pointId: string) => yPoints.removePoint(site, pointId);

/** Stuknięcie kratki kroku punktu (`toggleStep`). Zwraca punkt sprzed zmiany — do „Cofnij”. */
export function togglePointStep(site: string, point: WaterPoint, index: number, now: number = Date.now()): WaterPoint {
  const by = currentAuthor();
  const { by: _prev, ...stepped } = toggleStep(point, index, now);
  // D-A4: stawka zamrożona w chwili ukończenia punktu (z rozliczenia budowy, typ albo domyślna).
  const next = withFrozenRate(point, stepped, pointRateFor(getSiteBilling(site), point.type));
  yPoints.savePoint(site, { ...next, ...(by ? { by } : {}) });
  return point;
}

/** „Cofnij” kratki: wracają tylko kroki, autor i stawka — obwód i wysokość zmienione w międzyczasie zostają. */
export function restorePointSteps(site: string, before: WaterPoint): void {
  const cur = yPoints.get(site).points.find((p) => p.id === before.id);
  if (!cur) return;
  const { by: _by, rate: _rate, ...rest } = cur;
  yPoints.savePoint(site, { ...rest, steps: before.steps, ...(before.by ? { by: before.by } : {}), ...(before.rate !== undefined ? { rate: before.rate } : {}) });
}

export const pointsDump = () => yPoints.dump();
export const mergePointsDump = (raw: unknown) => yPoints.mergeDump(raw);
export const subscribePoints = (cb: () => void) => yPoints.subscribe(cb);
