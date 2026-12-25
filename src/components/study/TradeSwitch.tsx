import { useMemo, useState } from "react";
import { ArrowLeftRight, ChevronDown, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { pluralPl } from "@/lib/plural";
import { openSettingsTab, requestSettingsSection } from "@/lib/settingsDeepLink";
import { requestCardSection } from "@/lib/study/cardSection";
import type { SiteInfo } from "@/lib/study/sites";
import { switchTrade } from "@/lib/study/tradeSwitch";
import { TRADE_IDS, tradeOf, tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";
import { cn } from "@/lib/utils";
import { TradeIcon } from "./TradeIcon";

/**
 * Bieżąca branża obok tytułu Pracy i menu do jej zmiany. Widać ją zawsze, także przy jednej włączonej: przełączenie na
 * wyłączoną branżę ją włącza, więc nie trzeba wiedzieć o Ustawieniach. Pod branżami jest zmiana branży samej budowy z ekranu,
 * bo o to też może chodzić komuś, kto tu stuknął.
 */
export function TradeSwitch({ trade, sites, current, onOpenCard }: {
  trade: TradeId;
  sites: readonly SiteInfo[];
  current?: SiteInfo;
  onOpenCard: (siteId: string) => void;
}) {
  // Znak branży „wskakuje” tylko po zmianie, nie przy wejściu do działu.
  const [changed, setChanged] = useState(false);
  const counts = useMemo(() => {
    const by = new Map<TradeId, number>();
    for (const s of sites) by.set(tradeOf(s), (by.get(tradeOf(s)) ?? 0) + 1);
    return by;
  }, [sites]);
  const { label } = tradePack(trade);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="chip" size="chip-md" aria-label={`Branża: ${label}`} className="shrink-0 bg-card font-medium data-[state=open]:bg-muted coarse:-my-1" data-testid="trade-switch">
          <TradeIcon key={trade} trade={trade} className={cn("size-4 text-primary-ink", changed && "motion-safe:animate-scale-in")} />
          {label}
          <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]" data-testid="trade-menu">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Branża, w której teraz pracujesz</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={trade} onValueChange={(id) => { if (id !== trade) { setChanged(true); switchTrade(id as TradeId); } }}>
          {TRADE_IDS.map((id) => {
            const n = counts.get(id) ?? 0;
            return (
              <DropdownMenuRadioItem key={id} value={id} className="gap-3 rounded-field py-2 coarse:min-h-14">
                <TradeIcon trade={id} className="size-5 shrink-0 text-primary-ink" />
                <span className="min-w-0">
                  <span className="block font-medium">{tradePack(id).label}</span>
                  <span className="block text-xs text-muted-foreground">{n > 0 ? `${n} ${pluralPl(n, ["budowa", "budowy", "budów"])}` : tradePack(id).about}</span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {current && (
          <DropdownMenuItem className="gap-2" onSelect={() => { requestCardSection("papiery"); onOpenCard(current.id); }}>
            <ArrowLeftRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 truncate">Zmień branżę budowy „{current.name}”</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="gap-2" onSelect={() => { requestSettingsSection("general", "Branże"); openSettingsTab("general"); }}>
          <Settings className="size-4 shrink-0 text-muted-foreground" aria-hidden />Ustawienia branż
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
