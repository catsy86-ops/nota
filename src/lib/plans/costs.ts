import { isElectricSystem, type MaterialItem, type PlanPrices } from "./model";
import { cableKey, pipeLabel, symbolLabel, type PipeRow, type PlanSummary, type SymbolRow } from "./summary";

/**
 * Koszty zestawienia (P1 planu rozwoju): ceny jednostkowe przypięte do MATERIAŁU, nie do wiersza — rura to
 * instalacja i średnica, symbol to typ i instalacja, pozycja ręczna to jej id. Ta sama rura szacunkowo i z pomiarem
 * ma jedną cenę. Liczą się tylko ilości pewne jak w „Do braków” (`shortageItems`) plus szacunki ze skalą — bez
 * trybu „bez skali” (piksele) i bez tras czy symboli do weryfikacji. Zapas na docinki dotyczy tylko metrów rur.
 */

/** Przewód ma cenę według rodzaju, niezależnie od instalacji i wielkości liter. */
export const priceKeyPipe = (r: Pick<PipeRow, "system" | "diameterMm" | "cable">) =>
  isElectricSystem(r.system) ? `przewod|${cableKey(r.cable ?? r.system)}` : `rura|${r.system}|${r.diameterMm ?? ""}`;
export const priceKeySymbol = (r: Pick<SymbolRow, "type" | "system">) => `symbol|${r.type}|${r.system ?? ""}`;
export const priceKeyItem = (i: Pick<MaterialItem, "id">) => `pozycja|${i.id}`;

export interface CostLine {
  key: string;
  label: string;
  /** Ilość do wyceny: metry rur już z zapasem, sztuki, ilość pozycji ręcznej. */
  qty: number;
  unit: "m" | "szt";
  /** Cena jednostkowa; brak = jeszcze nie wpisana. */
  unitPrice?: number;
  /** Wartość = ilość × cena (grosze zaokrąglone); brak przy braku ceny. */
  cost?: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function costLines(s: PlanSummary, prices: PlanPrices, wastePct = 0): { lines: CostLine[]; total: number; missing: number } {
  const factor = 1 + Math.max(0, wastePct) / 100;
  const pipeMeters = new Map<string, { row: PipeRow; meters: number }>();
  for (const row of [...s.pipes.confirmed, ...s.pipes.estimated]) {
    if (row.meters === null) continue;
    const key = priceKeyPipe(row);
    const cur = pipeMeters.get(key);
    if (cur) cur.meters += row.meters;
    else pipeMeters.set(key, { row, meters: row.meters });
  }
  const lines: CostLine[] = [];
  const push = (key: string, label: string, qty: number, unit: CostLine["unit"]) => {
    const unitPrice = prices[key];
    lines.push({ key, label, qty, unit, ...(unitPrice !== undefined ? { unitPrice, cost: round2(qty * unitPrice) } : {}) });
  };
  for (const [key, { row, meters }] of pipeMeters) push(key, pipeLabel(row), round2(meters * factor), "m");
  for (const r of s.symbols.verified) push(priceKeySymbol(r), symbolLabel(r), r.count, "szt");
  for (const i of s.items) if (i.verified) push(priceKeyItem(i), i.description, i.quantity, i.unit === "szt" ? "szt" : "m");
  const total = round2(lines.reduce((sum, l) => sum + (l.cost ?? 0), 0));
  return { lines, total, missing: lines.filter((l) => l.unitPrice === undefined).length };
}

/** „1 234,50 zł” — kwota z groszami. */
export const moneyText = (n: number) => `${n.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;
