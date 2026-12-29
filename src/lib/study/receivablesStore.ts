import { useEffect, useMemo, useReducer } from "react";
import { useInvoices, useInvoiceStatuses, useInvoicedBySite } from "@/lib/ksef/invoicesStore";
import { useShifts } from "@/lib/shifts/store";
import { localDayKey } from "@/lib/dayDone";
import type { BillingStatement, SiteBilling } from "./billing";
import { billedInvoices } from "./billingInvoice";
import { getSiteBilling, subscribeBilling } from "./billingStore";
import { worksOutsideQuote } from "./quoteFromSite";
import { useJobs } from "./jobsStore";
import { getSitePoints, subscribePoints } from "./pointsStore";
import { receivables, type Receivables } from "./receivables";
import { dayKeyOf, workOn } from "./report";
import { siteMinutesIndex, sumSiteMinutes } from "./siteHours";
import { siteStatement } from "./siteStatement";
import { siteExtraWorks } from "./extraWorks";
import { useSiteDirectory, useStudyJournal } from "./studyProjection";
import { useNow } from "@/lib/dayClock";

/** Rozliczenie zlecenia własnego: karta nie ma wtedy „Pieniędzy”, więc sposób sprzed zmiany rodzaju się nie liczy. */
const NO_BILLING: SiteBilling = { modes: [], typeRates: {}, stageAmounts: {}, payments: [] };

/**
 * R3.1 „Należności” dla widoku: zestawienia budów (jak w `SiteBillingDues` — godziny do dziś z dziennika i Grafiku,
 * punkty, etapy, wpłaty), zlecenia i faktury złożone w `receivables`. Liczone raz na zmianę danych; budowy
 * w archiwum i bez wybranego sposobu rozliczenia (ani zaakceptowanych robót dodatkowych z kwotą) są pomijane.
 */
export function useReceivables(): Receivables {
  const journal = useStudyJournal();
  const dir = useSiteDirectory();
  const shifts = useShifts();
  const jobs = useJobs();
  const invoices = useInvoices();
  const received = useInvoicedBySite();
  const statuses = useInvoiceStatuses();
  // Chwila z zegara doby: terminy płatności przechodzą w „po terminie” z dniem, bez `Date.now()` w memo.
  const dayNow = useNow(0);
  // Rozliczenia i punkty to osobne mapy dokumentu bez stabilnego zrzutu całości — licznik wersji przelicza je przy zmianie.
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const offBilling = subscribeBilling(bump);
    const offPoints = subscribePoints(bump);
    return () => { offBilling(); offPoints(); };
  }, []);

  return useMemo(() => {
    void version;
    const cards = Object.fromEntries(dir.map((s) => [s.id, s]));
    const today = localDayKey();
    const workOf = (key: string) => workOn(shifts, key)?.minutes ?? 0;
    const statements = new Map<string, BillingStatement>();
    const statementsEur = new Map<string, BillingStatement>();
    // Raz dla wszystkich budów: przy każdej osobno cały dziennik byłby grupowany od nowa.
    const minutesOf = siteMinutesIndex(journal, cards, workOf, dayKeyOf);
    const extraEntries = journal.filter((e) => e.extraWork);
    const siteInvoices = new Map<string, { number: string; dueDate?: string }>();
    for (const site of dir) {
      if (site.archived) continue;
      // Pieniądze zlecenia własnego liczy zlecenie (`receivables`); karta nie ma wtedy rozliczenia z szefem. Zostają tylko
      // roboty dodatkowe spoza wyceny — przeniesione do niej byłyby policzone drugi raz (audyt P1).
      const job = jobs.get(site.id);
      const billing = job ? NO_BILLING : getSiteBilling(site.id);
      // P2.1: zaakceptowane roboty dodatkowe liczą się niezależnie od sposobu rozliczenia (jak w karcie, `SiteBillingDues`).
      const works = siteExtraWorks(extraEntries, site.id);
      const extras = !job ? works : job.status === "paid" ? [] : worksOutsideQuote(works, job.items);
      // Kwoty w euro mają własne zestawienie; `billingStatement` pomija je w złotych, więc tu wchodzą bez znacznika waluty.
      const inEur = extras.filter((w) => w.currency === "EUR" && w.accepted !== undefined).map((w) => ({ ...w, currency: undefined }));
      if (inEur.length > 0) statementsEur.set(site.id, siteStatement({ site, billing: NO_BILLING, hours: undefined, points: [], extras: inEur, invoiced: undefined }));
      if (billing.modes.length === 0 && !extras.some((w) => w.accepted !== undefined && w.amount !== undefined && !w.currency)) continue;
      // Faktury z dawnego rozliczenia opłacały dawną robotę: ich wpłaty nie mogą pokryć robót dodatkowych zlecenia.
      const invoiced = job ? undefined : billedInvoices(invoices, statuses, site.id);
      if (invoiced) siteInvoices.set(site.id, invoiced.last);
      const hours = sumSiteMinutes(minutesOf(site.id, "0000-01-01", today));
      statements.set(site.id, siteStatement({ site, billing, hours, points: getSitePoints(site.id).points, extras, invoiced }));
    }
    const created = new Map(dir.map((s) => [s.id, s.created]));
    return receivables({ now: dayNow, statements, statementsEur, siteInvoices, siteCreated: (id) => created.get(id), jobs, invoices, received });
  }, [journal, dir, shifts, jobs, invoices, statuses, received, dayNow, version]);
}
