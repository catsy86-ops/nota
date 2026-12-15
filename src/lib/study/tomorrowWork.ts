import { pluralPl } from "@/lib/plural";
import { openServiceCalls, serviceDayKey } from "./service";
import { dueDayValue } from "./shortages";
import type { SiteCard } from "./sites";

/**
 * Praca w wierszu „Jutro” na Dziś (D1 planu rozwoju): dostawy zamówionych braków i wizyty serwisowe z terminem na
 * jutro. Dzisiejsze i zaległe są już w „Terminach z Pracy” na Dziś (`studyReminders`), więc tu tylko dokładnie jutro.
 */
export function workTomorrow(
  siteCards: Readonly<Record<string, Pick<SiteCard, "archived" | "shortages" | "service">>>,
  now: number,
): { deliveries: number; services: number } {
  const d = new Date(now);
  const tomorrow = serviceDayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
  let deliveries = 0;
  let services = 0;
  for (const card of Object.values(siteCards)) {
    if (card.archived !== undefined) continue;
    deliveries += (card.shortages ?? []).filter((x) => x.status === "ordered" && dueDayValue(x.due) === tomorrow).length;
    services += openServiceCalls(card.service ?? []).filter((c) => c.due === tomorrow).length;
  }
  return { deliveries, services };
}

/** Dopisek do wiersza „Jutro”: „2 dostawy · serwis”; pusto, gdy nic nie ma. */
export function workTomorrowText({ deliveries, services }: { deliveries: number; services: number }): string {
  const parts: string[] = [];
  if (deliveries > 0) parts.push(deliveries === 1 ? "dostawa" : `${deliveries} ${pluralPl(deliveries, ["dostawa", "dostawy", "dostaw"])}`);
  if (services > 0) parts.push(services === 1 ? "serwis" : `${services} ${pluralPl(services, ["serwis", "serwisy", "serwisów"])}`);
  return parts.join(" · ");
}
