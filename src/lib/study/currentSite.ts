import { useMemo } from "react";
import { activeSitesByRecency } from "./siteRecency";
import { findSiteByName, type SiteInfo } from "./sites";
import { getStudy, siteDirectoryOf, useSiteDirectory, useStudyJournal, useStudySlice } from "./studyProjection";
import { defaultTrade, useTradePrefs } from "./tradePrefs";
import { tradeOf } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Budowa na ekranie „Budowa” — z niej bierze się też branża obok tytułu Pracy, więc nagłówek zawsze mówi to, co ekran.
 * Kolejno: budowa arkusza wpisu (`study.site`, z dowolnej branży), potem ostatnio używana z bieżącej branży.
 * `undefined` = bieżąca branża nie ma jeszcze żadnej budowy; ekran proponuje wtedy nową, a pozostałe pokazuje w rzędzie.
 */
export function currentSite(sites: readonly SiteInfo[], draftSite: string, trade: TradeId): SiteInfo | undefined {
  return findSiteByName(sites, draftSite) ?? sites.find((s) => tradeOf(s) === trade);
}

/**
 * Branża na ekranie poza Reactem, ta sama co obok tytułu Pracy. Zapisana `def` nie wystarcza: budowa z drugiego
 * urządzenia może mieć branżę wyłączoną tutaj, a wtedy nowa budowa dostawała inną niż ta z nagłówka.
 */
export function screenTrade(): TradeId {
  const s = getStudy();
  const site = findSiteByName(siteDirectoryOf(s).filter((x) => x.archived === undefined), s.site);
  return site ? tradeOf(site) : defaultTrade();
}

export function useCurrentSite(): { sites: SiteInfo[]; current: SiteInfo | undefined; trade: TradeId } {
  const dir = useSiteDirectory();
  const journal = useStudyJournal();
  const draftSite = useStudySlice((s) => s.site);
  const { def } = useTradePrefs();
  const sites = useMemo(() => activeSitesByRecency(dir, journal), [dir, journal]);
  const current = currentSite(sites, draftSite, def);
  return { sites, current, trade: current ? tradeOf(current) : def };
}
