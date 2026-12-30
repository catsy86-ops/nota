import { dniPl } from "@/lib/plural";
import { formatIn, type Currency } from "@/lib/format/money";
import { round2 } from "./billing";
import type { ExtraWork } from "./extraWorks";
import { fittingKey } from "./fittings";
import { jobCurrency, jobIncome, quoteTotals, type Job, type JobInvoiced } from "./jobs";
import type { MaterialUsage } from "./materialUsage";
import { mileageCost, type MileageEntry } from "./mileage";
import { itemsFromExtraWorks, worksOutsideQuote } from "./quoteFromSite";
import type { Shortage } from "./shortages";
import { hoursDay, type SiteHours } from "./siteHours";

/**
 * „Zysk” zlecenia własnego: kwota dla klienta minus materiał, dojazdy i inne koszty, oraz ile to daje na godzinę.
 * Tylko na ekran wykonawcy. Wynik nie może trafić do PDF-u, raportu ani paczki budowy: pilnuje tego
 * `jobProfit.private.test.ts` (kto importuje ten plik i co jest w dokumentach).
 *
 * Założenia:
 * - Przychód netto (`jobIncome`): VAT nie jest zyskiem. Ceny z cennika, stawka za km i inne koszty liczą się tak, jak są wpisane.
 * - Rabat jest już w kwocie dla klienta. Zaliczka i wpłaty niczego nie zmieniają, bo to zapłata tej samej kwoty.
 * - Praca właściciela nie jest kosztem: po to jest wynik na godzinę.
 * - Czego nie da się policzyć, trafia do `gaps`, a wynik jest wtedy górną granicą (`atMost`), nie zyskiem.
 */

export type ProfitGap =
  /** Pozycje materiału bez ceny. */
  | { kind: "unpriced"; count: number }
  /** We wpisach jest mniej materiału, niż wyceniono; reszta mogła nie zostać wpisana. */
  | { kind: "belowQuote"; quoted: number }
  /** Dostarczone braki, których nie ma we wpisach: bez ceny, z ilością jako dowolnym tekstem. */
  | { kind: "delivered"; count: number }
  /** Koszty w złotych przy wycenie w euro: bez kursu nie da się ich odjąć. */
  | { kind: "pln"; amount: number }
  /** Godziny wpisało kilka osób, a zapłaty dla pomocnika nie ma w kosztach. */
  | { kind: "crew"; persons: number }
  /** Robota trwa: koszty i godziny mogą dojść. */
  | { kind: "open" };

export interface JobProfit {
  currency: Currency;
  /** Przychód ze zlecenia (netto przy VAT) i z robót dodatkowych spoza wyceny. */
  income: number;
  extra: number;
  /** `vat`: przychód jest pomniejszony o VAT. */
  vat: boolean;
  /** `used`: z wpisów; `quote`: ceny zakupu z wyceny, gdy wpisy nie mają kosztu; `none`: nic nie wpisano. */
  material: { amount: number; source: "used" | "quote" | "none" };
  /** Zawsze w złotych. `shared`: część tras prowadziła przez kilka budów i jest podzielona po równo. */
  trips: { amount: number; count: number; shared: boolean };
  other: number;
  profit: number;
  minutes: number;
  /** Dni z wpisem, ale bez wpisanych godzin. */
  daysWithoutHours: number;
  /** Zysk na godzinę; `null` bez godzin albo bez zysku. */
  hourly: number | null;
  /** Roboty dodatkowe, których nie policzono: bez zgody, bez kwoty albo w innej walucie. */
  uncounted: number;
  gaps: ProfitGap[];
  /** Zysk jest górną granicą. */
  atMost: boolean;
  /** Wynik na godzinę jest górną granicą. */
  hourlyAtMost: boolean;
}

export interface ProfitInput {
  siteId: string;
  /** `undefined` = budowa szefa: zysku się nie liczy. */
  job: Job | undefined;
  invoiced?: JobInvoiced;
  works: readonly ExtraWork[];
  usage: Pick<MaterialUsage, "cost" | "unpriced" | "total" | "totalPipes">;
  shortages?: readonly Pick<Shortage, "text" | "status">[];
  trips: readonly MileageEntry[];
  hours?: readonly SiteHours[];
  /** Dni z wpisami na tej budowie („RRRR-MM-DD”, mogą się powtarzać). */
  entryDays: readonly string[];
}

/** Koszt przejazdów budowy; trasa przez kilka budów dzieli się między nie po równo. */
export function siteTrips(entries: readonly MileageEntry[], siteId: string): JobProfit["trips"] {
  let amount = 0, count = 0, shared = false;
  for (const e of entries) {
    const sites = new Set(e.siteIds);
    if (!sites.has(siteId)) continue;
    amount += mileageCost(e.distance, e.rate) / sites.size;
    count++;
    if (sites.size > 1) shared = true;
  }
  return { amount: round2(amount), count, shared };
}

/** Roboty dodatkowe w cenach wyceny: przy cenach z VAT zostaje z nich część netto. */
const worksIncome = (sum: number, doc: Job["doc"]) => round2(doc?.vatMode === "gross" ? sum / (1 + (doc.vatRate ?? 0) / 100) : sum);

/** `null` = budowa szefa albo zlecenie bez żadnej kwoty dla klienta. */
export function jobProfit({ siteId, job, invoiced, works, usage, shortages = [], trips, hours = [], entryDays }: ProfitInput): JobProfit | null {
  if (!job) return null;
  const currency = jobCurrency(job);
  const euro = currency === "EUR";
  const inCurrency = works.filter((w) => w.amount === undefined || (w.currency ?? "PLN") === currency);
  const income = jobIncome(job, invoiced);
  // Faktura większa niż wycena (np. z rozliczenia) zawiera już część robót dodatkowych — nie liczymy ich drugi raz.
  const invoicedOver = invoiced?.gross === undefined ? 0 : Math.max(0, income - jobIncome(job));
  const outside = worksIncome(worksOutsideQuote(inCurrency, job.items).reduce((s, w) => s + (w.amount ?? 0), 0), job.doc);
  const extra = round2(Math.max(0, outside - invoicedOver));
  if (income + extra <= 0) return null;

  const gaps: ProfitGap[] = [];
  const quoted = quoteTotals(job).material;
  // Zużycie jest w złotych, więc przy wycenie w euro koszt materiału da tylko sama wycena.
  const used = euro ? null : usage.cost;
  const material: JobProfit["material"] = used !== null ? { amount: used, source: "used" }
    : quoted > 0 ? { amount: quoted, source: "quote" } : { amount: 0, source: "none" };
  const zeroPriced = job.items.filter((i) => i.kind === "material" && i.price === 0).length;
  // Pozycje bez ceny z wpisów i z wyceny to często te same rzeczy, więc liczy się jedno źródło, nie suma.
  const unpriced = material.source === "used" ? usage.unpriced : euro && quoted > 0 ? zeroPriced : usage.unpriced || zeroPriced;
  if (unpriced > 0) gaps.push({ kind: "unpriced", count: unpriced });
  if (material.source === "used" && material.amount < quoted) gaps.push({ kind: "belowQuote", quoted });
  if (material.source !== "quote") {
    const logged = new Set([...usage.total, ...usage.totalPipes].map((m) => fittingKey(m.name)));
    const delivered = shortages.filter((s) => s.status === "delivered" && !logged.has(fittingKey(s.text))).length;
    if (delivered > 0) gaps.push({ kind: "delivered", count: delivered });
  }

  const drive = siteTrips(trips, siteId);
  if (euro) {
    const pln = round2(drive.amount + (material.source === "none" ? usage.cost ?? 0 : 0));
    if (pln > 0) gaps.push({ kind: "pln", amount: pln });
  }
  const other = job.otherCosts ?? 0;
  const profit = round2(income + extra - material.amount - (euro ? 0 : drive.amount) - other);

  const minutes = hours.reduce((s, h) => s + h.minutes, 0);
  const withHours = new Set(hours.map(hoursDay));
  const daysWithoutHours = [...new Set(entryDays)].filter((d) => !withHours.has(d)).length;
  const persons = new Set(hours.map((h) => (h.by ?? "").toLocaleLowerCase("pl"))).size;
  if (persons > 1) gaps.push({ kind: "crew", persons });
  if (job.status !== "done" && job.status !== "paid") gaps.push({ kind: "open" });

  const hourlyWorks = inCurrency.filter((w) => w.amount === undefined);
  const uncounted = works.filter((w) => w.accepted === undefined).length
    + works.filter((w) => w.accepted !== undefined && !inCurrency.includes(w)).length
    // Zgoda „wg stawki” wchodzi do wyceny osobną pozycją; stawka 1 służy tylko do sprawdzenia, czy już tam jest.
    + itemsFromExtraWorks(hourlyWorks, job.items, 1).items.length;

  return {
    currency, income, extra, vat: job.doc?.vatMode !== undefined, material, trips: drive, other, profit,
    minutes, daysWithoutHours, hourly: minutes > 0 && profit > 0 ? round2((profit * 60) / minutes) : null,
    uncounted, gaps, atMost: gaps.length > 0, hourlyAtMost: gaps.length > 0 || daysWithoutHours > 0,
  };
}

/** Wynik w jednym wierszu: „najwyżej 1200 zł · 85 zł/h”, „strata co najmniej 200 zł”. */
export function profitSummary(p: JobProfit): string {
  const sum = formatIn(p.currency, Math.abs(p.profit));
  if (p.profit < 0) return `strata ${p.atMost ? "co najmniej " : ""}${sum}`;
  const total = `${p.atMost ? "najwyżej " : ""}${sum}`;
  if (p.hourly === null) return total;
  const upTo = p.hourlyAtMost && !p.atMost ? "do " : "";
  return `${total} · ${upTo}${formatIn(p.currency, Math.round(p.hourly))}/h`;
}

/** Bez ceny: krótko, do zwiniętego wiersza i do składników. */
export const unpricedText = (count: number) => `bez ${count} pozycji bez ceny`;

/** Czego brakuje w wyniku, zdaniami. */
export function profitNotes(p: JobProfit): string[] {
  const notes = p.gaps.map((g) => {
    switch (g.kind) {
      case "unpriced": return `Policzono ${unpricedText(g.count)}. Ceny wpiszesz w zakładce „Materiał”.`;
      case "belowQuote": return `Wyceniono materiał za ${formatIn(p.currency, g.quoted)}, a we wpisach jest go mniej. Sprawdź, czy wszystko jest wpisane.`;
      case "delivered": return `Dostarczone braki (${g.count}) nie mają ceny. Dopisz je do wpisu albo do innych kosztów.`;
      case "pln": return `Nie odjęto ${formatIn("PLN", g.amount)} kosztów, bo wycena jest w euro.`;
      case "crew": return `Godziny są od ${g.persons} osób. Zapłatę dla pomocnika dopisz do innych kosztów.`;
      case "open": return "Robota trwa: koszty i godziny mogą jeszcze dojść.";
    }
  });
  if (p.uncounted > 0) notes.push(`Nie policzono robót dodatkowych bez zgody albo kwoty w walucie wyceny: ${p.uncounted}.`);
  if (p.minutes === 0) notes.push("Wpisz godziny na budowie, żeby zobaczyć zysk na godzinę.");
  else if (p.daysWithoutHours > 0) notes.push(`${dniPl(p.daysWithoutHours)} z wpisem, ale bez wpisanych godzin.`);
  if (p.vat) notes.push("Przychód jest bez VAT. Koszty liczą się tak, jak są wpisane.");
  return notes;
}
