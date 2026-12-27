import { measureRoute, metersPerPixel } from "./geometry";
import { isElectricSymbol, isElectricSystem, type MaterialItem, type PipeRoute, type PlanCalibration, type SymbolType, type SystemType, type DetectedSymbol } from "./model";
import { SYMBOL_META, SYSTEM_META } from "./systems";

/**
 * Zestawienie materiałów analizy (faza 7) — liczone przy odczycie z tras, symboli i ręcznych pozycji.
 * Rury grupowane po instalacji i średnicy, przewody po instalacji i rodzaju (E9), osobno według pewności pomiaru:
 *  - „potwierdzone” — trasa zatwierdzona, nie szacunkowa, plan ze skalą,
 *  - „szacunkowe” — zatwierdzona i oznaczona jako szacunkowa, ze skalą,
 *  - „bez skali” — zatwierdzona, ale plan bez kalibracji: tylko piksele, NIGDY metry,
 *  - „do weryfikacji” — trasy niezatwierdzone (np. z propozycji), poza pewnym zestawieniem.
 * Symbole: zatwierdzone w sztukach, niezatwierdzone osobno. Wiersze z tras są tylko do odczytu —
 * zmienia się je w trasie (D10); ręczne pozycje edytuje się w zestawieniu.
 */

export type PipeGroupStatus = "confirmed" | "estimated" | "noScale" | "unverified";

/** Ten sam przewód wpisany inną wielkością liter to jeden wiersz i jedna cena. */
export const cableKey = (cable: string) => cable.toLocaleLowerCase("pl");

const STATUS_SUFFIX: Record<PipeGroupStatus, string> = {
  confirmed: " — pomiar potwierdzony",
  estimated: " — szacunkowo",
  noScale: " — bez skali (tylko piksele)",
  unverified: " do weryfikacji",
};

/** Nagłówek grupy: „Rury”, „Przewody” albo „Rury i przewody”, zależnie od tego, co w niej jest. */
export function pipeStatusLabel(status: PipeGroupStatus, rows: readonly Pick<PipeRow, "system">[]): string {
  const cables = rows.filter((r) => isElectricSystem(r.system)).length;
  return `${cables === 0 ? "Rury" : cables === rows.length ? "Przewody" : "Rury i przewody"}${STATUS_SUFFIX[status]}`;
}

export interface PipeRow {
  key: string;
  status: PipeGroupStatus;
  system: SystemType;
  diameterMm?: number;
  /** Rodzaj przewodu (tylko instalacje elektryczne). */
  cable?: string;
  /** Suma w metrach; `null` = bez skali. */
  meters: number | null;
  pixels: number;
  routeIds: string[];
}

export interface SymbolRow {
  key: string;
  type: SymbolType;
  system?: SystemType;
  count: number;
  verified: boolean;
  symbolIds: string[];
}

export interface PlanSummary {
  pipes: Record<PipeGroupStatus, PipeRow[]>;
  symbols: { verified: SymbolRow[]; unverified: SymbolRow[] };
  items: MaterialItem[];
  hasScale: boolean;
}

const SYSTEM_ORDER = Object.keys(SYSTEM_META) as SystemType[];

export function buildSummary(data: { routes: readonly PipeRoute[]; symbols: readonly DetectedSymbol[]; items: readonly MaterialItem[]; calibration: PlanCalibration | null }): PlanSummary {
  const mpp = metersPerPixel(data.calibration);
  const groups = new Map<string, PipeRow>();
  for (const r of data.routes) {
    const m = measureRoute(r, mpp);
    const status: PipeGroupStatus = !r.verified ? "unverified" : m.status;
    const key = `${status}|${r.system}|${r.cable ? cableKey(r.cable) : r.diameterMm ?? ""}`;
    let g = groups.get(key);
    if (!g) { g = { key, status, system: r.system, ...(r.diameterMm !== undefined ? { diameterMm: r.diameterMm } : {}), ...(r.cable ? { cable: r.cable } : {}), meters: mpp === null ? null : 0, pixels: 0, routeIds: [] }; groups.set(key, g); }
    g.pixels += m.lengthPixels;
    if (g.meters !== null && m.lengthMeters !== null) g.meters += m.lengthMeters;
    g.routeIds.push(r.id);
  }
  const pipes: PlanSummary["pipes"] = { confirmed: [], estimated: [], noScale: [], unverified: [] };
  for (const g of groups.values()) pipes[g.status].push(g);
  const byOrder = (a: PipeRow, b: PipeRow) => SYSTEM_ORDER.indexOf(a.system) - SYSTEM_ORDER.indexOf(b.system) || (a.diameterMm ?? 1e9) - (b.diameterMm ?? 1e9) || (a.cable ?? "").localeCompare(b.cable ?? "", "pl", { numeric: true });
  for (const k of Object.keys(pipes) as PipeGroupStatus[]) pipes[k].sort(byOrder);

  const sym = new Map<string, SymbolRow>();
  for (const s of data.symbols) {
    const key = `${s.verified}|${s.type}|${s.system ?? ""}`;
    let g = sym.get(key);
    if (!g) { g = { key, type: s.type, ...(s.system ? { system: s.system } : {}), count: 0, verified: s.verified, symbolIds: [] }; sym.set(key, g); }
    g.count++;
    g.symbolIds.push(s.id);
  }
  const symbolOrder = Object.keys(SYMBOL_META) as SymbolType[];
  const rows = [...sym.values()].sort((a, b) => symbolOrder.indexOf(a.type) - symbolOrder.indexOf(b.type) || SYSTEM_ORDER.indexOf(a.system ?? "unknown") - SYSTEM_ORDER.indexOf(b.system ?? "unknown"));
  return {
    pipes,
    symbols: { verified: rows.filter((r) => r.verified), unverified: rows.filter((r) => !r.verified) },
    items: [...data.items],
    hasScale: mpp !== null,
  };
}

/** „Rura ZW Ø16” albo „Przewód YDYp 3×2,5” — opis wiersza (CSV, braki w Pracy). */
export function pipeLabel(r: Pick<PipeRow, "system" | "diameterMm" | "cable">): string {
  if (isElectricSystem(r.system)) return r.cable ?? `Przewód ${SYSTEM_META[r.system].short} (bez rodzaju)`;
  return `Rura ${SYSTEM_META[r.system].short}${r.diameterMm !== undefined ? ` Ø${String(r.diameterMm).replace(".", ",")}` : " (bez średnicy)"}`;
}

/** „YDYp 3×2,5” — na planie i liście tras, gdzie słowo „Przewód” zabiera miejsce. */
export const shortCable = (cable: string) => cable.replace(/^(?:Przewód|Kabel)\s+/i, "");

export function symbolLabel(r: Pick<SymbolRow, "type" | "system">): string {
  if (isElectricSymbol(r.type)) return SYMBOL_META[r.type].label;
  return `${SYMBOL_META[r.type].label}${r.system ? ` ${SYSTEM_META[r.system].short}` : ""}`;
}

/** Czy w zestawieniu są trasy przewodów. */
export const hasCables = (s: PlanSummary): boolean => Object.values(s.pipes).some((rows) => rows.some((r) => isElectricSystem(r.system)));

/** Metry z dokładnością do 0,01 („12,35”). */
export const metersText = (m: number) => m.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Pozycje do przekazania jako braki budowy w Pracy: TYLKO rury z potwierdzonym pomiarem (ze skalą)
 * i zatwierdzone symbole oraz zatwierdzone ręczne pozycje. Szacunki, bez skali i do weryfikacji — nie.
 * Ta sama nazwa i jednostka to jedna pozycja z sumą: braki budowy trzymają jedną ilość na nazwę, więc druga pozycja
 * nadpisałaby pierwszą (np. ta sama skrętka w dwóch instalacjach).
 */
export function shortageItems(s: PlanSummary): { text: string; qty: string }[] {
  const all: { text: string; n: number; unit: "m" | "szt"; pipe?: boolean }[] = [
    ...s.pipes.confirmed.filter((r) => r.meters !== null).map((r) => ({ text: pipeLabel(r), n: r.meters!, unit: "m" as const, pipe: true })),
    ...s.symbols.verified.map((r) => ({ text: symbolLabel(r), n: r.count, unit: "szt" as const })),
    ...s.items.filter((i) => i.verified).map((i) => ({ text: i.description, n: i.quantity, unit: i.unit })),
  ];
  const byName = new Map<string, (typeof all)[number]>();
  for (const i of all) {
    const key = `${i.unit}|${i.text.toLocaleLowerCase("pl")}`;
    const cur = byName.get(key);
    if (cur) cur.n += i.n; else byName.set(key, i);
  }
  return [...byName.values()].map((i) => ({ text: i.text, qty: `${i.pipe ? metersText(i.n) : i.n.toLocaleString("pl-PL")} ${i.unit === "szt" ? "szt." : "m"}` }));
}

/** Wiadomość zamówienia z analizy (P8 planu końcowego): nazwa analizy i pewne pozycje, bez formatowania. */
export function planOrderText(planName: string, items: readonly { text: string; qty: string }[]): string {
  return [`Zamówienie — ${planName}:`, ...items.map((i) => `• ${i.text}: ${i.qty}`)].join("\n");
}
