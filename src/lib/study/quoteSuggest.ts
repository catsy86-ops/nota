import type { CompanyPricing } from "@/lib/pricing";
import { catalogPipes, SYSTEMS } from "./catalog";
import { FITTING_SUGGESTIONS, fittingKey } from "./fittings";
import { fold } from "./siteKey";
import { PIPE_SUGGESTIONS } from "./pipes";
import { BASE_TRADE, TRADE_IDS, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { priceOf, type PriceList } from "./materialUsage";
import type { QuoteKind } from "./jobs";

/**
 * Podpowiedzi do formularza pozycji wyceny (plan wycen i klientów, 4.2; jednostki — B3 planu branż): materiał z cennika
 * kształtek i cena po nazwie. Czyste funkcje nad cennikami z `pricingStore.ts`; formularz tylko je woła.
 */

/** Cena z jednostką, za którą obowiązuje; bez jednostki formularz zostaje przy domyślnej rodzaju pozycji. */
export interface UnitPrice {
  price: number;
  unit?: string;
}

interface PriceChip extends UnitPrice {
  name: string;
  unit: string;
}

/** Rury i przewody z katalogów: ich cena w cenniku jest za metr, nie za sztukę. */
const LENGTHS = new Set([
  ...PIPE_SUGGESTIONS,
  ...SYSTEMS.flatMap((s) => catalogPipes(s.id)),
  ...TRADE_IDS.flatMap((id) => (tradePack(id).material.lengthGroups ?? []).flatMap((g) => g.items)),
].map(fittingKey));

/**
 * Kształtki i rury (albo osprzęt i przewody innej branży) z katalogu podpowiedzi, które mają cenę w cenniku (nazwa z ogonkami z katalogu, nie złożony klucz cennika).
 * Własne nazwy spoza katalogu mają cenę, ale chip dla nich pojawi się dopiero, gdy wpiszesz nazwę (`suggestPrice`).
 */
export function materialChips(prices: PriceList, trade: TradeId = BASE_TRADE): PriceChip[] {
  const { pieceGroups, lengthGroups } = tradePack(trade).material;
  const priced = (names: readonly string[], unit: string) => names.flatMap((name) => {
    const price = priceOf(prices, name);
    return price === undefined ? [] : [{ name, price, unit }];
  });
  return [
    ...priced(pieceGroups?.flatMap((g) => g.items) ?? FITTING_SUGGESTIONS, "szt."),
    ...priced(lengthGroups?.flatMap((g) => g.items) ?? PIPE_SUGGESTIONS, "m"),
  ];
}

/** „Rura PEX 16”, „przewód YDYp”: po pierwszym słowie, w formach używanych w nazwie pozycji. */
const LENGTH_WORDS = /^(rur(a|y|ka|ki)|przew(od|ody)|kab(el|le)|peszel|otulin(a|y))\b/;

/** Czy materiał liczy się na metry: z katalogu, z własnych wpisów albo po nazwie („Rura…”, „Przewód…”). */
export function isLength(name: string, ownLengths?: ReadonlySet<string>): boolean {
  const key = fittingKey(name);
  return LENGTHS.has(key) || !!ownLengths?.has(key) || LENGTH_WORDS.test(fold(name.trim()));
}

/**
 * Cena z cennika dla wpisanej nazwy pozycji: robocizna z cennika robocizny (nazwa bez ogonków i wielkości liter),
 * materiał z cennika kształtek. `ownLengths` — klucze własnych rur i przewodów z wpisów budowy (`fittingKey`), też liczone
 * w metrach. `undefined` = brak dopasowania; pusta nazwa nigdy nie pasuje.
 */
export function suggestPrice(kind: QuoteKind, name: string, pricing: CompanyPricing, prices: PriceList, ownLengths?: ReadonlySet<string>): UnitPrice | undefined {
  const key = fittingKey(name);
  if (!key) return undefined;
  if (kind === "material") {
    const price = priceOf(prices, name);
    return price === undefined ? undefined : { price, unit: isLength(name, ownLengths) ? "m" : "szt." };
  }
  const item = pricing.items.find((i) => fittingKey(i.name) === key);
  return item && { price: item.price, ...(item.unit ? { unit: item.unit } : {}) };
}
