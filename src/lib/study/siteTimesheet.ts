import { csvFixed2 } from "@/lib/format/money";
import { hourlyRateIn, type ShiftData } from "@/lib/shifts/model";
import { cell } from "@/lib/shifts/timesheet";
import type { JournalEntry } from "./journalEntry";
import { dayHours, hoursDay, type DayHours, type SiteHours } from "./siteHours";
import { dayKeyOf, workOn } from "./report";
import { entrySiteId } from "./sites";

/**
 * Godziny na budowach w miesiącu jako CSV z kosztem robocizny (2.6 planu Praca 2026-10-24).
 * Godziny dnia (z Grafiku) dzielone między budowy zasadą z `dayHours` (wpisane ręcznie albo równo),
 * koszt = godziny × stawka z Grafiku (`hourlyRate`). Dzień bez zmiany wchodzi tylko z godzinami wpisanymi ręcznie przy budowie.
 * Osobne wiersze: dzień i budowa, potem podsumowanie per budowa, „Bez budowy” i „Bez podziału”.
 * Gdy w miesiącu godziny wpisało kilka osób, dochodzi kolumna „Osoba” i osobny wiersz na osobę; stawka jest jedna, z Grafiku.
 * H3.6: `exclude` (zlecenia własne) wypada w całości — także z podziału godzin dnia, bo plik idzie do szefa.
 */
interface SiteTimesheetInput {
  shifts: ShiftData;
  sites: Readonly<Record<string, { name?: string; hours?: readonly SiteHours[] }>>;
  journal: readonly JournalEntry[];
  year: number;
  month: number;
  /** Id budów pominiętych w pliku (fuchy). */
  exclude?: ReadonlySet<string>;
}

const hoursText = (min: number) => csvFixed2(min / 60);
const moneyText = (zl: number) => csvFixed2(zl);
const pad = (n: number) => String(n).padStart(2, "0");

export function buildSiteTimesheetCsv({ shifts, sites: allSites, journal: allJournal, year, month, exclude }: SiteTimesheetInput): string {
  const sites = exclude?.size ? Object.fromEntries(Object.entries(allSites).filter(([id]) => !exclude.has(id))) : allSites;
  const journal = exclude?.size ? allJournal.filter((e) => !exclude.has(entrySiteId(e))) : allJournal;
  const monthKey = `${year}-${pad(month + 1)}`;
  const rate = Math.max(0, hourlyRateIn(shifts, monthKey));
  const crew = new Set(Object.values(sites).flatMap((c) => (c.hours ?? []).filter((h) => h.id.startsWith(monthKey)).map((h) => h.id.slice(hoursDay(h).length)))).size > 1;
  const detail: (string | number)[][] = [["Data", "Budowa", "Godziny", "Koszt (zł)", ...(crew ? ["Osoba"] : [])]];
  const perSite = new Map<string, { name: string; minutes: number }>();
  let restMinutes = 0;
  let undividedMinutes = 0;

  const last = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= last; d++) {
    const key = `${year}-${pad(month + 1)}-${pad(d)}`;
    const minutes = Math.max(0, workOn(shifts, key)?.minutes ?? 0);
    const day: DayHours = dayHours(journal, sites, minutes, key, dayKeyOf);
    let assigned = 0;
    for (const s of day.sites) {
      if (s.minutes === null) continue;
      assigned += s.minutes;
      if (s.minutes <= 0) continue;
      const cur = perSite.get(s.siteId) ?? { name: s.site, minutes: 0 };
      cur.minutes += s.minutes;
      perSite.set(s.siteId, cur);
      for (const p of crew && s.people ? s.people : [{ by: undefined, minutes: s.minutes }]) {
        detail.push([key, s.site, hoursText(p.minutes), moneyText((p.minutes / 60) * rate), ...(crew ? [p.by ?? "bez imienia"] : [])]);
      }
    }
    if (day.sites.some((s) => s.minutes === null)) undividedMinutes += Math.max(0, minutes - assigned);
    if (day.rest > 0) restMinutes += day.rest;
  }

  const sum = [...perSite.values()].reduce((acc, s) => acc + s.minutes, 0) + restMinutes + undividedMinutes;
  const rows: (string | number)[][] = [...detail, []];
  rows.push(["Podsumowanie", "", "", ""]);
  rows.push(["Budowa", "Godziny", "Koszt (zł)", ""]);
  for (const s of [...perSite.values()].sort((a, b) => b.minutes - a.minutes)) rows.push([s.name, hoursText(s.minutes), moneyText((s.minutes / 60) * rate), ""]);
  if (restMinutes > 0) rows.push(["Bez budowy", hoursText(restMinutes), moneyText((restMinutes / 60) * rate), ""]);
  if (undividedMinutes > 0) rows.push(["Bez podziału (budowy bez godzin)", hoursText(undividedMinutes), moneyText((undividedMinutes / 60) * rate), ""]);
  rows.push(["Razem", hoursText(sum), moneyText((sum / 60) * rate), ""]);
  rows.push(["Stawka (zł/h)", rate > 0 ? moneyText(rate) : "nie ustawiona", "", ""]);
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
