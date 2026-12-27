import { createContext, useContext, useMemo } from "react";
import type { AnalysisProject } from "@/lib/plans/model";
import { useSiteDirectory } from "@/lib/study/studyProjection";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { BASE_TRADE, tradeOf } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";

/**
 * Branże otwartej analizy (E9): najpierw branża budowy planu, a bez budowy — bieżąca; potem pozostałe włączone. Od nich
 * zależy, które instalacje i symbole są na listach i co jest wybrane na start. To, co już stoi na planie, widać zawsze.
 */
const PlanTradesContext = createContext<readonly TradeId[]>([BASE_TRADE]);
export const PlanTradesProvider = PlanTradesContext.Provider;
export const usePlanTrades = () => useContext(PlanTradesContext);

export function useTradesOf(project: AnalysisProject | undefined): readonly TradeId[] {
  const { on, def } = useTradePrefs();
  const sites = useSiteDirectory();
  const site = project?.siteId ? sites.find((s) => s.id === project.siteId) : undefined;
  const first = site ? tradeOf(site) : def;
  return useMemo(() => [first, ...on.filter((t) => t !== first)], [first, on]);
}
