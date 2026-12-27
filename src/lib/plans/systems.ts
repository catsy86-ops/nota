import type { TradeId } from "@/lib/study/trades/types";
import { isElectricSymbol, isElectricSystem, SYMBOL_TYPES, SYSTEM_TYPES, type DetectedSymbol, type SymbolType, type SystemType } from "./model";

/**
 * Rodzaje instalacji: nazwa, skrót z planów i kolor trasy na planie. Kolory dobrane tak, żeby odróżniały
 * się od siebie i od czarnych linii zrzutu z DWG (zimna — niebieska, ciepła — czerwona jak na armaturze).
 */
export const SYSTEM_META: Record<SystemType, { label: string; short: string; color: string }> = {
  cold: { label: "Zimna woda", short: "ZW", color: "#1e6fd9" },
  hot: { label: "Ciepła woda", short: "CWU", color: "#d6342b" },
  heating: { label: "Ogrzewanie", short: "CO", color: "#e07800" },
  sewage: { label: "Kanalizacja", short: "KAN", color: "#7a5230" },
  power: { label: "Elektryczna", short: "EL", color: "#15803d" },
  data: { label: "Teletechniczna", short: "TT", color: "#0e7490" },
  other: { label: "Inna", short: "INNA", color: "#7b4fc9" },
  unknown: { label: "Nierozpoznana", short: "?", color: "#6b7280" },
};

/** `system` mają symbole elektryczne: ich instalacja wynika z rodzaju. Nazwy jak w katalogu osprzętu elektryka. */
export const SYMBOL_META: Record<SymbolType, { label: string; system?: SystemType }> = {
  outlet: { label: "Punkt poboru" },
  valve: { label: "Zawór" },
  manifold: { label: "Rozdzielacz" },
  elbow: { label: "Kolano" },
  tee: { label: "Trójnik" },
  riser: { label: "Podejście / pion" },
  socket: { label: "Gniazdo pojedyncze", system: "power" },
  socketDouble: { label: "Gniazdo podwójne", system: "power" },
  socketIp44: { label: "Gniazdo IP44", system: "power" },
  socket400: { label: "Gniazdo 400 V", system: "power" },
  socketRj45: { label: "Gniazdo RJ45", system: "data" },
  switch: { label: "Włącznik pojedynczy", system: "power" },
  switchDouble: { label: "Włącznik podwójny", system: "power" },
  switchStair: { label: "Włącznik schodowy", system: "power" },
  light: { label: "Punkt oświetleniowy", system: "power" },
  motion: { label: "Czujnik ruchu", system: "power" },
  junction: { label: "Puszka rozgałęźna", system: "power" },
  board: { label: "Rozdzielnica", system: "power" },
  charger: { label: "Ładowarka auta", system: "power" },
  other: { label: "Inny" },
};

export const symbolSystem = (s: Pick<DetectedSymbol, "type" | "system">): SystemType | undefined => SYMBOL_META[s.type].system ?? s.system;

const SHARED = ["other", "unknown"];
/** Najpierw rodzaje branży planu, potem pozostałych włączonych, na końcu wspólne. `current` zostaje na liście zawsze. */
function forTrades<T extends string>(all: readonly T[], electric: (t: T) => boolean, trades: readonly TradeId[], current?: T): T[] {
  const own = trades.flatMap((trade) => all.filter((t) => !SHARED.includes(t) && electric(t) === (trade === "elektryk")));
  const list = [...own, ...all.filter((t) => SHARED.includes(t))];
  return current && !list.includes(current) ? [current, ...list] : list;
}
export const systemsFor = (trades: readonly TradeId[], current?: SystemType) => forTrades(SYSTEM_TYPES, isElectricSystem, trades, current);
export const symbolTypesFor = (trades: readonly TradeId[], current?: SymbolType) => forTrades(SYMBOL_TYPES, isElectricSymbol, trades, current);

/** Typowe średnice na planach wod-kan i CO (mm) — podpowiedzi w polu średnicy. */
export const COMMON_DIAMETERS = [12, 14, 16, 18, 20, 22, 25, 26, 28, 32, 40, 50, 63, 75, 90, 110, 125, 160] as const;

/**
 * Przyciąganie kąta: punkt `p` po odcinku od `from` ustawiony na najbliższy kąt co 45° (0, 45, 90…),
 * z zachowaniem długości rzutu. Rury na planach biegną prawie zawsze poziomo, pionowo albo po skosie.
 */
export function snapAngle(from: { x: number; y: number }, p: { x: number; y: number }): { x: number; y: number } {
  const dx = p.x - from.x, dy = p.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return p;
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const round = (v: number) => Math.round(v * 10) / 10;
  return { x: round(from.x + Math.cos(angle) * len), y: round(from.y + Math.sin(angle) * len) };
}
