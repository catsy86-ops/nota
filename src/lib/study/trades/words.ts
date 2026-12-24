import { tradePack } from "./registry";
import type { TradeId } from "./types";

/** Nagłówki materiału: „Kształtki” i „Rury” albo „Osprzęt” i „Przewody”. */
export interface MaterialTitles { pieces: string; lengths: string }

/** Suma z budów różnych branż nie może nazywać się „Kształtki” — wtedy nagłówki mówią tylko, w czym liczymy. */
const MIXED: MaterialTitles = { pieces: "Materiał w sztukach", lengths: "Materiał w metrach" };

/** „kształtki i rury” albo „osprzęt i przewody”; przy kilku branżach — „materiał”. */
export function materialPhrase(trades: readonly TradeId[]): string {
  if (trades.length > 1) return "materiał";
  const { pieces, lengths } = tradePack(trades[0]).material;
  return `${pieces.accMany} i ${lengths.accMany}`;
}

/** Nagłówki dla materiału z budów podanych branż; jedna branża — jej słowa. */
export function materialTitles(trades: Iterable<TradeId>): MaterialTitles {
  const [first, ...rest] = new Set(trades);
  if (rest.length > 0) return MIXED;
  const { pieces, lengths } = tradePack(first).material;
  return { pieces: pieces.title, lengths: lengths.title };
}
