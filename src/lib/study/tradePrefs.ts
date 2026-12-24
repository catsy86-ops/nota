import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { BASE_TRADE, isTradeId, TRADE_IDS } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Branże włączone na tym urządzeniu (Ustawienia → Praca → „Branże”) i domyślna dla nowych budów. Przy jednej
 * włączonej wybór branży nie pojawia się nigdzie w Pracy. Wyłączenie niczego nie usuwa ani nie zmienia: budowa
 * zachowuje swoją branżę, etapy, punkty i dokumenty (`tradeOf` czyta kartę, nie to ustawienie).
 */
export interface TradePrefs {
  /** Włączone, w kolejności paczek; zawsze co najmniej jedna. */
  on: TradeId[];
  /** Branża nowej budowy — zawsze jedna z włączonych. */
  def: TradeId;
}

export const DEFAULT_TRADE_PREFS: TradePrefs = { on: [BASE_TRADE], def: BASE_TRADE };

/** Dowolny zapis → poprawne ustawienie: nieznane branże odpadają, pusta lista wraca do hydraulika. */
export function cleanTradePrefs(raw: unknown): TradePrefs {
  const p = (raw && typeof raw === "object" ? raw : {}) as { on?: unknown; def?: unknown };
  const on = TRADE_IDS.filter((id) => Array.isArray(p.on) && p.on.includes(id));
  if (on.length === 0) return DEFAULT_TRADE_PREFS;
  return { on, def: isTradeId(p.def) && on.includes(p.def) ? p.def : on[0] };
}

/**
 * Włącza albo wyłącza branżę. Ostatniej włączonej nie da się wyłączyć (`null`), a wyłączenie domyślnej przenosi
 * domyślną na pierwszą z pozostałych.
 */
export function toggleTrade(prefs: TradePrefs, id: TradeId): TradePrefs | null {
  const on = TRADE_IDS.filter((t) => (t === id ? !prefs.on.includes(t) : prefs.on.includes(t)));
  if (on.length === 0) return null;
  return { on, def: on.includes(prefs.def) ? prefs.def : on[0] };
}

export const tradePrefsStore = createPersistedStore<TradePrefs>(PRACA.trades, DEFAULT_TRADE_PREFS, {
  merge: (_def, stored) => cleanTradePrefs(stored),
});
export const useTradePrefs = () => tradePrefsStore.use();
/** Branża budowy zakładanej teraz. */
export const defaultTrade = (): TradeId => tradePrefsStore.get().def;
