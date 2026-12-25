import { haptic } from "@/lib/haptics";
import { toastWithUndo } from "@/lib/undoToast";
import { getSiteBilling } from "./billingStore";
import { currentSite } from "./currentSite";
import { setSite, setSiteTrade } from "./siteActions";
import { activeSitesByRecency } from "./siteRecency";
import type { SiteInfo } from "./sites";
import { STAGES_MAX } from "./stages";
import { getStudy, siteDirectoryOf } from "./studyProjection";
import { tradePrefsStore, withTrade, type TradePrefs } from "./tradePrefs";
import { tradeOf, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { trackUse } from "./usage";

/**
 * Zapisuje branże i przechodzi na budowę bieżącej: obecna zostaje, jeśli jest z tej branży, inaczej ostatnio używana.
 * Bez żadnej budowy tej branży `site` to `null`, a ekran „Budowa” proponuje założenie nowej. `undo` oddaje branże i budowę.
 */
export function applyTrades(next: TradePrefs): { site: SiteInfo | null; undo: () => void } {
  const prefs = tradePrefsStore.get();
  const s = getStudy();
  const draftSite = s.site;
  const sites = activeSitesByRecency(siteDirectoryOf(s), s.journal);
  const here = currentSite(sites, draftSite, prefs.def);
  const site = here && tradeOf(here) === next.def ? here : sites.find((x) => tradeOf(x) === next.def) ?? null;
  tradePrefsStore.set(next);
  setSite(site?.name ?? "");
  // Budowa przed branżami: `setSite` sam przestawia bieżącą branżę, a wrócić mają dokładnie poprzednie ustawienia.
  return { site, undo: () => { setSite(draftSite); tradePrefsStore.set(prefs); } };
}

/** Przełącznik branży (obok tytułu Pracy, Ustawienia, paleta poleceń): wyłączoną branżę przy okazji włącza. */
export function switchTrade(id: TradeId): void {
  haptic("selection");
  trackUse("branza-przelacz");
  const { site, undo } = applyTrades(withTrade(tradePrefsStore.get(), id));
  toastWithUndo(`Branża: ${tradePack(id).label}`, undo, {
    id: "trade-switch",
    description: `${site ? `Budowa: ${site.name}. ` : ""}Nowe budowy dostaną tę branżę.`,
  });
}

/** Zmiana branży jednej budowy razem z etapami, od razu i z „Cofnij”. */
export function changeSiteTrade(site: SiteInfo, next: TradeId): void {
  // Etap z kwotą zostaje: bez niego kwota wisiałaby w sumie rozliczenia, a nie byłoby pola, żeby ją zmienić.
  const changed = setSiteTrade(site.id, next, new Set(Object.keys(getSiteBilling(site.id).stageAmounts)));
  if (!changed) return;
  const { undo, skipped } = changed;
  toastWithUndo(`Branża budowy: ${tradePack(next).label}`, undo, {
    id: `site-trade-${site.id}`,
    description: `Etapy są z nowej listy. Zostały zrobione, własne i te z kwotą w rozliczeniu, a punkty bez zmian.${skipped.length > 0 ? ` Nie zmieściły się: ${skipped.map((s) => s.name).join(", ")} (najwyżej ${STAGES_MAX} etapów).` : ""}`,
  });
}
