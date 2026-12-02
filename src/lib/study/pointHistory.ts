import type { JournalEntry } from "./journalEntry";
import { KIND_LABEL, entryHeadline } from "./journalView";
import { POINT_STEPS, pointType, STEP_LABEL, type Room, type WaterPoint } from "./points";

/**
 * P4.2 „Wszystko o tym punkcie” (albo pomieszczeniu): kroki punktu (podejście, próba, biały montaż) i wpisy przypięte
 * do punktu — ze zdjęciami, problemami i ich rozwiązaniem — od najstarszego. Braki nie mają punktu, więc ich tu nie ma.
 */

export interface HistoryEvent {
  at: number;
  kind: "step" | "entry";
  /** Punkt, którego dotyczy (przy historii pomieszczenia). */
  point: string;
  title: string;
  text?: string;
  images: string[];
  /** Problem: otwarty albo rozwiązany (z datą). */
  problem?: { resolved?: number; solution?: string };
}

export function pointHistory(
  journal: readonly JournalEntry[],
  points: readonly Pick<WaterPoint, "id" | "type" | "steps">[],
): HistoryEvent[] {
  const label = new Map(points.map((p) => [p.id, pointType(p.type).label]));
  const out: HistoryEvent[] = [];
  for (const p of points) {
    for (const s of POINT_STEPS) {
      const at = p.steps[s];
      if (at !== undefined) out.push({ at, kind: "step", point: label.get(p.id)!, title: `Odhaczono: ${STEP_LABEL[s]}`, images: [] });
    }
  }
  for (const e of journal) {
    if (!e.point || !label.has(e.point)) continue;
    const text = entryHeadline(e);
    out.push({
      at: e.at, kind: "entry", point: label.get(e.point)!, title: KIND_LABEL[e.kind], images: [...e.images, ...(e.after ?? [])],
      ...(text ? { text } : {}),
      ...(e.kind === "problem" ? { problem: { ...(e.resolved !== undefined ? { resolved: e.resolved } : {}), ...(e.solution ? { solution: e.solution } : {}) } } : {}),
    });
  }
  return out.sort((a, b) => a.at - b.at || (a.kind === b.kind ? 0 : a.kind === "step" ? -1 : 1));
}

/** Punkty pomieszczenia (do historii pomieszczenia). */
export const roomPoints = <P extends Pick<WaterPoint, "room">>(room: Pick<Room, "id">, points: readonly P[]): P[] => points.filter((p) => p.room === room.id);
