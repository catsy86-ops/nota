import { hydraulik } from "./hydraulik";
import type { TradeId, TradePack } from "./types";

/** Wszystkie paczki. Nowa branża: plik z treścią obok, wpis tutaj i w `TradeId`. */
export const TRADE_PACKS: Readonly<Record<TradeId, TradePack>> = { hydraulik };

/** Paczka branży; bez podanej — hydraulik, tak działa każda dotychczasowa budowa. */
export const tradePack = (id: TradeId = "hydraulik"): TradePack => TRADE_PACKS[id];
