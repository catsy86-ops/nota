import { pluralPl } from "@/lib/plural";
import { openServiceCalls, serviceDayKey } from "./service";
import { dueDayValue } from "./shortages";
import { bookedJobsOn, type Job } from "./jobs";
import type { SiteCard } from "./sites";

/**
 * Praca w wierszu „Jutro” na Dziś (D1 planu rozwoju): umówione zlecenia, dostawy zamówionych braków i wizyty serwisowe z terminem na
 * jutro. Dzisiejsze i zaległe są już w „Terminach z Pracy” na Dziś (`studyReminders`), więc tu tylko dokładnie jutro.
 */
export function workTomorrow(
  siteCards: Readonly<Record<string, Pick<SiteCard, "name" | "archived" | "shortages" | "service">>>,
  now: number,
  jobs: ReadonlyMap<string, Pick<Job, "status" | "term">> = new Map(),
): { deliveries: number; services: number; jobs: { name: string; time: string }[] } {
  const d = new Date(now);
  const tomorrow = serviceDayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
  let deliveries = 0;
  let services = 0;
  for (const card of Object.values(siteCards)) {
    if (card.archived !== undefined) continue;
    deliveries += (card.shortages ?? []).filter((x) => x.status === "ordered" && dueDayValue(x.due) === tomorrow).length;
    services += openServiceCalls(card.service ?? []).filter((c) => c.due === tomorrow).length;
  }
  return { deliveries, services, jobs: bookedJobsOn(tomorrow, siteCards, jobs).map(({ name, time }) => ({ name, time })) };
}

/** Dopisek do wiersza „Jutro”: „14:00 Łazienka u Nowaka · 2 dostawy · serwis”; pusto, gdy nic nie ma. */
export function workTomorrowText({ deliveries, services, jobs }: ReturnType<typeof workTomorrow>): string {
  const parts = jobs.map((j) => `${j.time} ${j.name}`);
  if (deliveries > 0) parts.push(deliveries === 1 ? "dostawa" : `${deliveries} ${pluralPl(deliveries, ["dostawa", "dostawy", "dostaw"])}`);
  if (services > 0) parts.push(services === 1 ? "serwis" : `${services} ${pluralPl(services, ["serwis", "serwisy", "serwisów"])}`);
  return parts.join(" · ");
}
