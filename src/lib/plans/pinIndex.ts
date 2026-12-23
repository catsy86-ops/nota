import { yjsStore } from "@/lib/yjsStore";
import { PLANS_MAP } from "./planRefs";
import type { PinFaultState } from "@/lib/study/faults";
import type { MarkColor } from "./model";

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

/** Analiza planu przypisana do budowy — dla wiersza „Analizy planów” w karcie budowy (P8). */
export interface SitePlanRef {
  pid: string;
  name: string;
  rev?: number;
}

/** Analizy z `siteId` budowy, od najnowszej zmiany — z mapy `plans` wprost, bez modułu Planów (jak `pinsForEntry`). */
export function plansForSite(siteId: string, doc: { getMap(name: string): { forEach(cb: (v: unknown, k: string) => void): void } } = yjsStore.doc): SitePlanRef[] {
  if (!siteId) return [];
  const out: (SitePlanRef & { at: number })[] = [];
  doc.getMap(PLANS_MAP).forEach((v, k) => {
    const [kind, pid, extra] = k.split(SEP);
    if (kind !== "p" || !pid || extra !== undefined) return;
    const p = v as { siteId?: unknown; name?: unknown; rev?: unknown; updatedAt?: unknown } | null;
    if (p?.siteId !== siteId) return;
    const name = typeof p.name === "string" ? p.name.slice(0, 120) : "Plan";
    out.push({ pid, name, ...(typeof p.rev === "number" && Number.isInteger(p.rev) ? { rev: p.rev } : {}), at: typeof p.updatedAt === "number" ? p.updatedAt : 0 });
  });
  return out.sort((a, b) => b.at - a.at).map(({ at: _at, ...r }) => r);
}

/** Kolor pinezki według stanu usterki (PL1): czerwony do naprawy, żółty w naprawie, akcent do sprawdzenia, zielony naprawiona. */
const STATE_COLOR = { open: "danger", overdue: "danger", fixing: "warning", check: "primary", fixed: "success" } as const satisfies Record<PinFaultState, MarkColor>;

/** Pinezki usterek w kolorze ich stanu, bez naprawionych przy `hideFixed`. Tylko widok — zapisany kolor zostaje. */
export function withFaultStates<M extends { entryId?: string; color?: MarkColor }>(marks: readonly M[], states: ReadonlyMap<string, PinFaultState>, hideFixed: boolean): readonly M[] {
  if (!marks.some((m) => m.entryId && states.has(m.entryId))) return marks;
  return marks.flatMap((m) => {
    const st = m.entryId ? states.get(m.entryId) : undefined;
    if (!st) return [m];
    return hideFixed && st === "fixed" ? [] : [{ ...m, color: STATE_COLOR[st] }];
  });
}

/**
 * Znaczniki do narysowania: pinezka wskazująca wpis, którego już nie ma w Dziennika, wygląda jak niepołączona
 * (Fala 1, 1.12). Tylko widok — zapis w Yjs zostaje, więc wpis przywrócony przez „Cofnij” odzyskuje połączenie.
 */
export function withoutDeadLinks<M extends { entryId?: string }>(marks: readonly M[], liveEntryIds: ReadonlySet<string>): readonly M[] {
  return marks.some((m) => m.entryId && !liveEntryIds.has(m.entryId))
    ? marks.map((m) => (m.entryId && !liveEntryIds.has(m.entryId) ? { ...m, entryId: undefined } : m))
    : marks;
}
