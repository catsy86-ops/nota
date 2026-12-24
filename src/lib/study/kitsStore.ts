import { useCallback, useSyncExternalStore } from "react";
import { yjsStore } from "@/lib/yjsStore";
import type { Kit } from "./kits";
import { BASE_TRADE } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { createYKits, type KitsState } from "./yKits";

/** Zestawy materiału żyją w dokumencie Yjs notatek (`yKits.ts`); widoki zmieniają je tylko akcjami poniżej. */
const yKits = createYKits(yjsStore.doc);

/** Zestawy jednej branży. */
export function useKits(trade: TradeId = BASE_TRADE): KitsState {
  return useSyncExternalStore(yKits.subscribe, useCallback(() => yKits.get(trade), [trade]));
}

/** Zestawy wszystkich branż — do szacunku materiału z punktów. */
export const useAllKits = (): Kit[] => useSyncExternalStore(yKits.subscribe, yKits.getAll);

export const getKits = (trade?: TradeId) => yKits.get(trade);
export const saveKit = (kit: Kit) => yKits.save(kit);
export const removeKit = (id: string) => yKits.remove(id);
export const restoreKit = (kit: Kit) => yKits.save(kit);
export const kitsDump = () => yKits.dump();
export const mergeKitsDump = (raw: unknown) => yKits.mergeDump(raw);
