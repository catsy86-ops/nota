import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import type { SiteInfo } from "@/lib/study/sites";
import { TRADE_IDS, tradeOf, tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { changeSiteTrade } from "@/lib/study/tradeSwitch";
import { TradeIcon } from "./TradeIcon";

/** Wybór jednej branży z podanych: pigułki ze znakiem i nazwą. Wspólny dla nowej budowy i karty. */
export function TradeChoice({ options, value, onChange, label }: { options: readonly TradeId[]; value: TradeId; onChange: (trade: TradeId) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((id) => (
        <Button key={id} type="button" variant="chip" size="chip-md" aria-pressed={value === id} onClick={() => { haptic("selection"); onChange(id); }}>
          <TradeIcon trade={id} />{tradePack(id).label}
        </Button>
      ))}
    </div>
  );
}

/**
 * Branża budowy w karcie (Papiery → „Budowa”): zmiana od razu, z „Cofnij”. Widać ją, gdy jest z czego wybierać —
 * przy jednej włączonej branży karta wygląda jak przed branżami. Zmiana podmienia tylko nieodhaczone etapy z listy
 * poprzedniej branży, które nie mają kwoty; punkty, materiał i wpisy zostają.
 */
export function SiteTradeRow({ site }: { site: SiteInfo }) {
  const { on } = useTradePrefs();
  const trade = tradeOf(site);
  const options = TRADE_IDS.filter((t) => t === trade || on.includes(t));
  if (options.length < 2) return null;

  return (
    <div className="space-y-1.5" data-testid="site-trade">
      <p className="text-xs text-muted-foreground">Branża</p>
      <TradeChoice options={options} value={trade} onChange={(next) => changeSiteTrade(site, next)} label="Branża budowy" />
    </div>
  );
}
