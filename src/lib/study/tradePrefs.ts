import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";
import { BASE_TRADE, isTradeId, TRADE_IDS } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Branże włączone na tym urządzeniu (Ustawienia → Ogólne → „Branże”) i bieżąca, czyli ta, w której teraz pracujesz.
 * Bieżącą zmienia przełącznik obok tytułu Pracy (`tradeSwitch.ts`) i wybór budowy innej branży (`followTrade`). Przy
 * jednej włączonej okna o branżę nie pytają. Wyłączenie niczego nie usuwa ani nie zmienia: budowa zachowuje swoją
 * branżę, etapy, punkty i dokumenty (`tradeOf` czyta kartę, nie to ustawienie).
 */
export interface TradePrefs {
  /** Włączone, w kolejności paczek; zawsze co najmniej jedna. */
  on: TradeId[];
  /** Bieżąca branża — zawsze jedna z włączonych. Dostaje ją nowa budowa. */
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
 * Włącza albo wyłącza branżę. Ostatniej włączonej nie da się wyłączyć (`null`), a wyłączenie bieżącej przenosi
 * bieżącą na pierwszą z pozostałych.
 */
export function toggleTrade(prefs: TradePrefs, id: TradeId): TradePrefs | null {
  const on = TRADE_IDS.filter((t) => (t === id ? !prefs.on.includes(t) : prefs.on.includes(t)));
  if (on.length === 0) return null;
  return { on, def: on.includes(prefs.def) ? prefs.def : on[0] };
}

/** Branża jako bieżąca; wyłączona przy tym się włącza. */
export const withTrade = (prefs: TradePrefs, id: TradeId): TradePrefs => ({ on: TRADE_IDS.filter((t) => t === id || prefs.on.includes(t)), def: id });

export const tradePrefsStore = createPersistedStore<TradePrefs>(PRACA.trades, DEFAULT_TRADE_PREFS, {
  merge: (_def, stored) => cleanTradePrefs(stored),
});
export const useTradePrefs = () => tradePrefsStore.use();
/** Branża budowy zakładanej teraz. */
export const defaultTrade = (): TradeId => tradePrefsStore.get().def;

/** Wybrano budowę tej branży, więc nowe budowy też ją dostaną. Wyłączonej branży nie włącza: to robi tylko przełącznik. */
export function followTrade(id: TradeId): void {
  const prefs = tradePrefsStore.get();
  if (prefs.def !== id && prefs.on.includes(id)) tradePrefsStore.set({ ...prefs, def: id });
}
