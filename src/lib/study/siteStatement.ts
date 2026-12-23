import { billingStatement, type BillingStatement, type SiteBilling } from "./billing";
import type { ExtraWork } from "./extraWorks";
import { pointStage, pointType, POINT_STEPS, type WaterPoint } from "./points";
import { siteStages } from "./stages";
import type { SiteInfo } from "./sites";

type StatementInput = Parameters<typeof billingStatement>[0];

/** Zestawienie „Pieniądze” jednej budowy: to samo w karcie (`SiteBillingDues`) i w Należnościach na Dziś (`receivablesStore`). */
export function siteStatement({ site, billing, hours, points, extras, invoiced }: {
  site: SiteInfo;
  billing: SiteBilling;
  hours: { minutes: number; unsplit: number } | undefined;
  points: readonly WaterPoint[];
  extras: ExtraWork[];
  invoiced: StatementInput["invoiced"];
}): BillingStatement {
  return billingStatement({
    billing, rate: site.rate, minutes: hours?.minutes ?? 0, unsplit: hours?.unsplit ?? 0,
    points: points.map((p) => ({ type: p.type, done: pointStage(p) === POINT_STEPS.length, rate: p.rate })),
    stages: siteStages(site), typeLabel: (id) => pointType(id).label,
    extras, invoiced,
  });
}
