import { byCircuitOrder, CIRCUIT_NAME_MAX, CIRCUITS_MAX, type CircuitTest } from "./measure";
import { fittingKey } from "./fittings";
import { pointType, type Room, type WaterPoint } from "./points";
import { tradePack } from "./trades/registry";

/**
 * Rozdzielnica (E1 i E2 planu `docs-zrobione/plan-elektryk-2026-12-26.md`): kolejność obwodów, obwody z punktów budowy i wiersze
 * opisu do druku. Sama logika — obwody leżą w `yMeasure.ts`, punkty w `yPoints.ts`, akcje na obu w `boardStore.ts`.
 */

/**
 * Nowe `order` po przestawieniu obwodu na miejsce `to`. Zwykle zmienia się tylko przestawiany (środek między sąsiadami),
 * więc drugi telefon poprawiający inny obwód niczego nie traci; gdy między sąsiadami nie ma już liczby, numerujemy całość.
 */
export function orderPatches(circuits: readonly CircuitTest[], id: string, to: number): { id: string; order: number }[] {
  const list = [...circuits].sort(byCircuitOrder);
  const from = list.findIndex((c) => c.id === id);
  const target = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from === target) return [];
  const [moved] = list.splice(from, 1);
  const prev = list[target - 1], next = list[target];
  const order = !prev ? next.order - 1 : !next ? prev.order + 1 : (prev.order + next.order) / 2;
  if ((!prev || order > prev.order) && (!next || order < next.order)) return [{ id, order }];
  list.splice(target, 0, moved);
  const start = Math.min(...list.map((c) => c.order));
  return list.map((c, i) => ({ id: c.id, order: start + i }));
}

export interface BoardDraft {
  /** Obwody do założenia, z punktami, które mają zasilać. */
  create: { name: string; points: string[] }[];
  /** Punkty dopisywane do obwodów, które już są (nowe gniazdo w kuchni → „Gniazda Kuchnia”). */
  attach: { circuit: string; points: string[] }[];
}

export const draftSize = (d: BoardDraft) => d.create.length + d.attach.length;

/** Punkty zasilane przez obwód, po id obwodu; punkt wskazujący usunięty obwód jest bez obwodu. */
export function pointsByCircuit(points: readonly WaterPoint[], circuits: readonly CircuitTest[]): Map<string, WaterPoint[]> {
  const out = new Map<string, WaterPoint[]>(circuits.map((c) => [c.id, []]));
  for (const p of points) if (p.circuit) out.get(p.circuit)?.push(p);
  return out;
}

/** Zajęta nazwa dostaje numer w nawiasie: „Siła Pokój 1 (2)”. Podbita końcówka („Pokój 2”) wskazałaby inne pomieszczenie. */
function freeName(base: string, taken: readonly string[]): string {
  let name = base;
  for (let n = 2; taken.includes(name); n++) {
    const suffix = ` (${n})`;
    name = `${base.slice(0, CIRCUIT_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
  }
  return name;
}

/**
 * Obwody z punktów, które żadnego jeszcze nie mają: gniazda pomieszczenia razem, oświetlenie budowy razem, płyta czy siła
 * osobno (`PointType.circuit`). To szkic do poprawienia — zabezpieczenia i przewodu nie zgadujemy.
 */
export function circuitsFromPoints(rooms: readonly Room[], points: readonly WaterPoint[], circuits: readonly CircuitTest[]): BoardDraft {
  const ids = new Set(circuits.map((c) => c.id));
  const taken = circuits.map((c) => c.name);
  /** Pomieszczenia zasilane przez obwód. */
  const feeds = new Map<string, Set<string>>();
  for (const p of points) if (p.circuit && ids.has(p.circuit)) feeds.set(p.circuit, (feeds.get(p.circuit) ?? new Set()).add(p.room));
  const roomName = (prefix: string, room: Room) => `${prefix} ${room.name}`.slice(0, CIRCUIT_NAME_MAX).trimEnd();
  /** Obwód do dopisania. Dwa pokoje o tej samej nazwie mają osobne obwody: liczy się ten, który zasila to pomieszczenie. */
  const existing = (name: string, prefix: string, room: Room | null): string | undefined => {
    const same = circuits.filter((c) => c.name === name);
    if (!room || rooms.filter((r) => roomName(prefix, r) === name).length < 2) return same[0]?.id;
    // „Gniazda Pokój (2)”, a z wersji sprzed 27.12.2026 „Gniazda Pokój 2”.
    const numbered = circuits.filter((c) => c.name.replace(/\s+(\d{1,3}|\(\d{1,3}\))$/, "") === name);
    return [...same, ...numbered].find((c) => feeds.get(c.id)?.has(room.id))?.id ?? same.find((c) => !feeds.has(c.id))?.id;
  };
  const create = new Map<string, { name: string; points: string[] }>();
  const attach = new Map<string, string[]>();
  for (const room of rooms) {
    for (const p of points) {
      if (p.room !== room.id || (p.circuit && ids.has(p.circuit))) continue;
      const rule = pointType(p.type).circuit;
      if (!rule) continue;
      const base = rule.per === "site" ? rule.name.slice(0, CIRCUIT_NAME_MAX) : roomName(rule.name, room);
      const have = rule.per === "point" ? undefined : existing(base, rule.name, rule.per === "room" ? room : null);
      if (have) { attach.set(have, [...(attach.get(have) ?? []), p.id]); continue; }
      const key = [rule.per, rule.name, rule.per === "site" ? "" : rule.per === "room" ? room.id : p.id].join("\u0001");
      const group = create.get(key);
      if (group) { group.points.push(p.id); continue; }
      if (circuits.length + create.size >= CIRCUITS_MAX) continue;
      const name = freeName(base, taken);
      taken.push(name);
      create.set(key, { name, points: [p.id] });
    }
  }
  return {
    create: [...create.values()],
    attach: [...attach].map(([circuit, list]) => ({ circuit, points: list })),
  };
}

const CABLE_ITEMS = (tradePack("elektryk").material.lengthGroups ?? []).filter((g) => g.id !== "inne").flatMap((g) => g.items);
const shortCable = (name: string) => name.replace(/^(?:Przewód|Kabel)\s+/i, "");
const cableKey = (name: string) => fittingKey(shortCable(name)).replace(/(\d)\s*[x*]\s*(?=\d)/g, "$1×").replace(/(\d)\.(?=\d)/g, "$1,");
/** Podpowiedzi przewodu z katalogu elektryka, bez słowa „Przewód” — w opisie obwodu wystarczy „YDYp 3×2,5”. */
export const CABLES: readonly string[] = CABLE_ITEMS.map(shortCable);

/** Przewód obwodu nazwą z katalogu („ydyp 3x2.5” → „Przewód YDYp 3×2,5”), żeby pasowały sumy i ceny; spoza katalogu — jak wpisany. */
export function circuitCable(circuits: readonly CircuitTest[]): (id: string) => string | undefined {
  const byId = new Map(circuits.map((c) => [c.id, c.cable]));
  return (id) => {
    const cable = byId.get(id);
    return cable && (CABLE_ITEMS.find((n) => cableKey(n) === cableKey(cable)) ?? cable);
  };
}

/** „RCD 1 · typ A”; bez grupy sam typ, bez obu pusty napis. */
export const rcdText = (c: Pick<CircuitTest, "rcdGroup" | "rcdType">): string => [c.rcdGroup, c.rcdType ? `typ ${c.rcdType}` : ""].filter(Boolean).join(" · ");

/** Nazwy grup RCD na budowie, w kolejności obwodów. */
export const rcdGroups = (circuits: readonly CircuitTest[]): string[] => [...new Set(circuits.flatMap((c) => (c.rcdGroup ? [c.rcdGroup] : [])))];

/** Szerokość aparatu w modułach z opisu zabezpieczenia: „B16 3P” → 3, „C20 3P+N” → 4; bez liczby biegunów jeden. */
export function modulesOf(protection: string | undefined): number {
  const m = /([1-4])\s*P(\s*\+\s*N)?(?![\p{L}\d])/iu.exec(protection ?? "");
  const poles = m ? Number(m[1]) : 1;
  return poles === 1 ? 1 : Math.min(4, poles + (m?.[2] ? 1 : 0));
}

export interface BoardLabel { head: string; text: string; modules: number }

/** Etykiety na paski: przed pierwszym obwodem grupy sam wyłącznik różnicowoprądowy (dwa moduły, a gdy chroni obwód 3-faz — cztery), potem obwody z numerem. */
export function boardLabels(circuits: readonly CircuitTest[]): BoardLabel[] {
  const seen = new Set<string>();
  const threePhase = new Set(circuits.filter((c) => modulesOf(c.protection) >= 3).map((c) => c.rcdGroup));
  return circuits.flatMap((c, i) => {
    const own: BoardLabel = { head: String(i + 1), text: c.name, modules: modulesOf(c.protection) };
    if (!c.rcdGroup || seen.has(c.rcdGroup)) return [own];
    seen.add(c.rcdGroup);
    return [{ head: c.rcdGroup, text: c.rcdType ? `typ ${c.rcdType}` : "", modules: threePhase.has(c.rcdGroup) ? 4 : 2 }, own];
  });
}

export interface BoardSheet { site: string; address?: string; date: string; rows: string[][]; labels: BoardLabel[] }

/** Opis rozdzielnicy do druku; wiersze w kolejności `BOARD_COLUMNS` (`boardPdf.ts`), puste pola jako „—”. */
export function buildBoardSheet(site: { name: string; address?: string }, circuits: readonly CircuitTest[], date: string): BoardSheet {
  const or = (t: string | undefined) => t || "—";
  return {
    site: site.name, ...(site.address ? { address: site.address } : {}), date,
    rows: circuits.map((c, i) => [String(i + 1), c.name, or(c.protection), or(c.cable), or(rcdText(c))]),
    labels: boardLabels(circuits),
  };
}
