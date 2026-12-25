import { createContext, useContext } from "react";
import { tradePack } from "@/lib/study/trades/registry";
import type { TradeId, TradePack } from "@/lib/study/trades/types";
import { useTradePrefs } from "@/lib/study/tradePrefs";

/**
 * Branża, w której pracuje dany fragment ekranu: karta i arkusz wpisu ustawiają branżę swojej budowy, więc pola w środku
 * mówią jej słowami i podpowiadają jej materiał. Poza budową (`null`) obowiązuje bieżąca branża (`tradePrefs.ts`).
 */
export const TradeContext = createContext<TradeId | null>(null);

export function useTrade(): TradeId {
  const { def } = useTradePrefs();
  return useContext(TradeContext) ?? def;
}

export const useTradePack = (): TradePack => tradePack(useTrade());
