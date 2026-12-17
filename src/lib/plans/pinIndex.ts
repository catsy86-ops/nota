import { yjsStore } from "@/lib/yjsStore";
import { PLANS_MAP } from "./planRefs";

/**
 * Indeks odwrotny pinezek (plan końcowy P5): które pinezki na planach wskazują wpis Dziennika — dla „Pokaż na planie”
 * w arkuszu wpisu. Czyta mapę `plans` wprost (klucze `a␁pid␁id`), bez modułu Planów: Dziennik jest w głównej paczce,
 * a Plany to leniwy fragment poza precache (D2). Wynik tylko wskazuje; edytor i tak czyta znacznik przez `cleanMark`.
 */
export interface PinRef {
  pid: string;
  markId: string;
}

const SEP = "\u0001";

export function pinsForEntry(entryId: string, doc: { getMap(name: string): { forEach(cb: (v: unknown, k: string) => void): void } } = yjsStore.doc): PinRef[] {
  if (!entryId) return [];
  const out: PinRef[] = [];
  const projects = new Set<string>();
  const marks: [string, string, unknown][] = [];
  doc.getMap(PLANS_MAP).forEach((v, k) => {
    const [kind, pid, id] = k.split(SEP);
    if (kind === "p" && pid) projects.add(pid);
    else if (kind === "a" && pid && id) marks.push([pid, id, v]);
  });
  for (const [pid, markId, v] of marks) {
    const m = v as { type?: unknown; entryId?: unknown } | null;
    if (projects.has(pid) && m?.type === "pin" && m.entryId === entryId) out.push({ pid, markId });
  }
  return out;
}

/** Parametr adresu edytora: znacznik do zaznaczenia i pokazania po otwarciu analizy (`?analiza=<pid>&znacznik=<id>`). */
export const MARK_PARAM = "znacznik";
