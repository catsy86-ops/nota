import { fittingKey } from "./fittings";
import { cleanQty, QUOTE_NAME_MAX, type QuoteItem } from "./jobs";
import { priceOf, type MaterialUsage, type PriceList } from "./materialUsage";
import { pointType, type WaterPoint } from "./points";
import { pointRateFor, type SiteBilling } from "./billing";
import type { ExtraWork } from "./extraWorks";

/**
 * Pozycje wyceny z tego, co o budowie już wiadomo (plan wycen i klientów, 4.4): punkty wodne × stawka za punkt z rozliczenia
 * budowy (robocizna) i zużyty materiał × cena z cennika kształtek (materiał). Zamiast „wyniku kalkulatora” z planu: kalkulatory
 * Pracy liczą spadki, ciśnienie próby i objętość rur — nie dają ilości, które da się wycenić; ilości dają punkty i wpisy
 * z kształtkami i rurami. Czyste funkcje: zwracają propozycję, a dopisanie robi formularz (z „Cofnij”).
 */

export type ProposedItem = Pick<QuoteItem, "kind" | "name" | "qty" | "unit" | "price">;

export interface QuoteProposal {
  items: ProposedItem[];
  /** Nazwy pozycji bez stawki albo ceny — nie zostały dodane. */
  noPrice: string[];
  /** Nazwy, które już są w wycenie — nie zostały dodane drugi raz. */
  existing: string[];
}

const trim = (name: string) => name.slice(0, QUOTE_NAME_MAX);

type Existing = Pick<QuoteItem, "name"> & Partial<Pick<QuoteItem, "price">>;

/**
 * Którzy kandydaci są już w wycenie. Jedna pozycja wyceny pokrywa jednego kandydata: dwie roboty o tej samej nazwie to dwie
 * roboty. Najpierw para z tą samą ceną, potem sama nazwa (cenę mogłeś poprawić).
 */
function covered(candidates: readonly { name: string; price?: number }[], existing: readonly Existing[]): Set<number> {
  const free = existing.map((i) => ({ key: fittingKey(i.name), price: i.price }));
  const out = new Set<number>();
  for (const samePrice of [true, false]) {
    candidates.forEach((c, n) => {
      if (out.has(n)) return;
      const key = fittingKey(c.name);
      const at = free.findIndex((f) => f.key === key && (!samePrice || f.price === c.price));
      if (at >= 0) { free.splice(at, 1); out.add(n); }
    });
  }
  return out;
}

function finish(candidates: { item: ProposedItem | null; name: string }[], existing: readonly Existing[]): QuoteProposal {
  const priced = candidates.flatMap((c) => (c.item ? [c.item] : []));
  const have = covered(priced, existing);
  let n = 0;
  const out: QuoteProposal = { items: [], noPrice: [], existing: [] };
  for (const { item, name } of candidates) {
    if (!item) { out.noPrice.push(name); continue; }
    if (have.has(n++)) { out.existing.push(item.name); continue; }
    out.items.push(item);
  }
  return out;
}

/** Robocizna z punktów: jedna pozycja na typ punktu — liczba punktów × stawka typu (albo stawka domyślna). Typ bez stawki trafia do `noPrice`. */
export function itemsFromPoints(points: readonly Pick<WaterPoint, "type">[], billing: Pick<SiteBilling, "pointRate" | "typeRates">, existing: readonly Pick<QuoteItem, "name">[]): QuoteProposal {
  const counts = new Map<string, number>();
  for (const p of points) { const id = pointType(p.type).id; counts.set(id, (counts.get(id) ?? 0) + 1); }
  const candidates = [...counts].map(([id, n]) => {
    const t = pointType(id);
    const rate = pointRateFor(billing, id);
    const qty = cleanQty(n);
    const name = trim(`${t.label} — punkt`);
    return { name: t.label, item: rate === undefined || qty === undefined ? null : { kind: "labor" as const, name, qty, unit: "pkt", price: rate } };
  });
  return finish(candidates, existing);
}

/**
 * Materiał ze zużycia: kształtki w sztukach i rury w metrach, z ceną z cennika kształtek (cena rury to zł za metr).
 * Pozycje bez ceny w cenniku trafiają do `noPrice` — cenę wpisze się w „Zużycie materiału” na karcie budowy.
 */
export function itemsFromUsage(usage: Pick<MaterialUsage, "total" | "totalPipes">, prices: PriceList, existing: readonly Pick<QuoteItem, "name">[]): QuoteProposal {
  // Kształtki w sztukach, rury w metrach (długość w cm); reszta jest ta sama: cena z cennika, ilość w limicie, nazwa w limicie.
  const used = [
    ...usage.total.map((f) => ({ name: f.name, qty: f.qty, unit: "szt." })),
    ...usage.totalPipes.map((p) => ({ name: p.name, qty: p.cm / 100, unit: "m" })),
  ];
  const candidates = used.map(({ name, qty, unit }) => {
    const price = priceOf(prices, name);
    const clean = cleanQty(qty);
    return { name, item: price === undefined || clean === undefined ? null : { kind: "material" as const, name: trim(name), qty: clean, unit, price } };
  });
  return finish(candidates, existing);
}

const workItemName = (w: Pick<ExtraWork, "label">) => trim(`Roboty dodatkowe: ${w.label}`);

/** Zaakceptowane roboty z kwotą, których nie ma jeszcze w wycenie — klient jest je winien poza kwotą zlecenia. */
export function worksOutsideQuote<T extends Pick<ExtraWork, "label" | "amount" | "accepted">>(works: readonly T[], items: readonly Existing[]): T[] {
  const owed = works.filter((w) => w.accepted !== undefined && w.amount !== undefined);
  const have = covered(owed.map((w) => ({ name: workItemName(w), price: w.amount })), items);
  return owed.filter((_, n) => !have.has(n));
}

/**
 * P2.1 Roboty dodatkowe → robocizna w wycenie (a z wyceny na fakturę): jedna pozycja „1 kpl.” na zaakceptowane roboty
 * z kwotą. Zaakceptowane bez kwoty („wg stawki”) wchodzą jako „1 h × stawka godzinowa budowy” (B2.10 planu
 * końcowego — ilość godzin poprawia się w wycenie); bez stawki budowy trafiają do `noPrice`. Niezaakceptowanych nie
 * proponujemy — klient jeszcze się nie zgodził.
 */
export function itemsFromExtraWorks(works: readonly Pick<ExtraWork, "label" | "amount" | "accepted">[], existing: readonly Existing[], rate?: number): QuoteProposal {
  const hourly = rate !== undefined && rate > 0 ? rate : undefined;
  const candidates = works.filter((w) => w.accepted !== undefined).map((w) => {
    const name = workItemName(w);
    if (w.amount !== undefined) return { name: w.label, item: { kind: "labor" as const, name, qty: 1, unit: "kpl.", price: w.amount } };
    return { name: w.label, item: hourly === undefined ? null : { kind: "labor" as const, name: trim(`${name} (wg stawki)`), qty: 1, unit: "h", price: hourly } };
  });
  return finish(candidates, existing);
}
