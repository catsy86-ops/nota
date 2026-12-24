import { elektryk } from "./elektryk";
import { hydraulik } from "./hydraulik";
import type { PointType, TradeId, TradePack } from "./types";

/** Wszystkie paczki, w kolejności na ekranie. Nowa branża: plik z treścią obok, wpis tutaj i w `TradeId`. */
export const TRADE_PACKS: Readonly<Record<TradeId, TradePack>> = { hydraulik, elektryk };
export const TRADE_IDS = Object.keys(TRADE_PACKS) as TradeId[];

/** Branża, którą mają budowy bez zapisanego pola `trade` — czyli wszystkie sprzed wyboru branż. */
export const BASE_TRADE: TradeId = "hydraulik";

export const isTradeId = (v: unknown): v is TradeId => typeof v === "string" && Object.hasOwn(TRADE_PACKS, v);

/** Pole `trade` z dokumentu albo kopii: hydraulika się nie zapisuje, a id z nowszej wersji zostaje, żeby edycja go nie zgubiła. */
export const cleanTrade = (v: unknown): string | undefined => (typeof v === "string" && v !== BASE_TRADE && /^[a-z]{2,24}$/.test(v) ? v : undefined);

/** Paczka branży; bez podanej — hydraulik, tak działa każda dotychczasowa budowa. */
export const tradePack = (id: TradeId = BASE_TRADE): TradePack => TRADE_PACKS[id];

/** Branża budowy. Nieznana (karta z nowszej wersji aplikacji) działa jak hydraulik, ale jej zapis zostaje w karcie. */
export const tradeOf = (site: { trade?: string } | null | undefined): TradeId => (isTradeId(site?.trade) ? site.trade : BASE_TRADE);
export const sitePack = (site: { trade?: string } | null | undefined): TradePack => TRADE_PACKS[tradeOf(site)];

const TYPE_OWNER = new Map<string, { trade: TradeId; type: PointType }>();
for (const id of TRADE_IDS) for (const type of TRADE_PACKS[id].points.types) if (!TYPE_OWNER.has(type.id)) TYPE_OWNER.set(type.id, { trade: id, type });

/** Rodzaj „Inny” jest wspólny dla branż — nie mówi, z której pochodzi punkt. */
export const OTHER_POINT = "inny";

/** Rodzaj punktu z dowolnej branży (budowa może mieć punkty dwóch); `null` = nieznany tej wersji. */
export const findPointType = (id: string): PointType | null => TYPE_OWNER.get(id)?.type ?? null;

/** Branża, z której jest rodzaj punktu; `null` dla „Innego” i nieznanego. */
export const pointTypeTrade = (id: string): TradeId | null => (id === OTHER_POINT ? null : TYPE_OWNER.get(id)?.trade ?? null);
