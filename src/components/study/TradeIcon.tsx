import { Droplets, Zap, type LucideIcon } from "lucide-react";
import type { TradeId } from "@/lib/study/trades/types";

const ICONS: Record<TradeId, LucideIcon> = { hydraulik: Droplets, elektryk: Zap };

/** Znak branży przy punktach i w wyborze branży. Ozdobny — nazwa branży zawsze stoi obok tekstem. */
export function TradeIcon({ trade, className = "size-4" }: { trade: TradeId; className?: string }) {
  const Icon = ICONS[trade];
  return <Icon className={className} aria-hidden />;
}
