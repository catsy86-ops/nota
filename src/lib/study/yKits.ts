import * as Y from "yjs";
import { cleanKit, KITS_MAX, storedKit, type Kit } from "./kits";
import { BASE_TRADE, isTradeId, TRADE_IDS, tradeOf, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { mergeStored } from "@/lib/extraFields";

/**
 * Zestawy materiału w Y.Doc notatek (H1.2) — synchronizacja i kopia jak reszta danych. Mapa `studyKits`:
 * klucz `k␁<id>` = zestaw (każdy osobno, więc dwa telefony edytujące różne zestawy się nie nadpisują),
 * klucz `own` = użytkownik zmienił listę hydraulika (od tej chwili bez przykładowych), `own:<branża>` — listę innej
 * branży. Osobno od `yStudy.ts`
 * (paczka startowa) — ładuje się z arkuszem wpisu.
 */

const KITS_ORIGIN = "kits";
const ownKey = (trade: TradeId) => (trade === BASE_TRADE ? "own" : `own:${trade}`);
const PREFIX = "k\u0001";

export interface KitsState {
  /** Zestawy od najstarszego dodanego (kolejność z `order`), albo przykładowe. */
  kits: Kit[];
  /** Lista zmieniona przez użytkownika (nie przykładowa). */
  own: boolean;
}

interface KitsDump {
  /** Lista hydraulika zmieniona. */
  own: boolean;
  /** Pozostałe branże ze zmienioną listą; brak = żadna. */
  ownTrades?: TradeId[];
  kits: Kit[];
}

export function createYKits(doc: Y.Doc) {
  const map = doc.getMap<unknown>("studyKits");
  let snapshot: Partial<Record<TradeId, KitsState>> = {};
  let all: Kit[] | null = null;
  const listeners = new Set<() => void>();
  map.observe(() => {
    snapshot = {};
    all = null;
    listeners.forEach((l) => l());
  });

  const isOwn = (trade: TradeId) => map.get(ownKey(trade)) === true;

  function stored(trade: TradeId): Kit[] {
    const out: { kit: Kit; order: number }[] = [];
    for (const [k, v] of map.entries()) {
      if (!k.startsWith(PREFIX)) continue;
      const kit = cleanKit(v);
      if (!kit || PREFIX + kit.id !== k || tradeOf(kit) !== trade) continue;
      const order = typeof (v as { order?: unknown }).order === "number" ? (v as { order: number }).order : 0;
      out.push({ kit, order });
    }
    return out.sort((a, b) => a.order - b.order || a.kit.name.localeCompare(b.kit.name, "pl") || a.kit.id.localeCompare(b.kit.id)).map((x) => x.kit);
  }

  /** Zestawy jednej branży; ten sam obiekt do następnej zmiany (`useSyncExternalStore`). */
  function get(trade: TradeId = BASE_TRADE): KitsState {
    const own = isOwn(trade);
    return (snapshot[trade] ??= { kits: own ? stored(trade) : tradePack(trade).kits.map((k) => structuredClone(k)), own });
  }

  /** Zestawy wszystkich branż — do szacunku materiału z punktów, bo budowa może mieć punkty z kilku. */
  const getAll = (): Kit[] => (all ??= TRADE_IDS.flatMap((t) => get(t).kits));

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  /** Pierwsza zmiana zapisuje przykładowe zestawy jako własne — dalej edytuje się je jak każdy inny. */
  function adopt(trade: TradeId): void {
    if (isOwn(trade)) return;
    map.set(ownKey(trade), true);
    tradePack(trade).kits.forEach((k, i) => { if (!map.has(PREFIX + k.id)) map.set(PREFIX + k.id, { ...storedKit(structuredClone(k)), order: i }); });
  }

  /** Zapis zestawu (nowego albo zmienionego); `false` = odrzucony (bez nazwy, bez pozycji, limit). */
  function save(kit: Kit): boolean {
    const clean = cleanKit(kit);
    if (!clean) return false;
    const trade = tradeOf(clean);
    let ok = true;
    doc.transact(() => {
      adopt(trade);
      const key = PREFIX + clean.id;
      const prev = map.get(key) as { order?: unknown } | undefined;
      if (!prev && stored(trade).length >= KITS_MAX) { ok = false; return; }
      const order = typeof prev?.order === "number" ? prev.order : Date.now();
      // Pola nowszej wersji zestawu zostają przy edycji na tej (D1.1).
      map.set(key, mergeStored({ ...storedKit(clean), order }, prev, ["id", "name", "fittings", "pipes", "forPoints", "kinds", "trade", "order"]));
    }, KITS_ORIGIN);
    return ok;
  }

  /** Usuwa zestaw; zwraca go do „Cofnij”. */
  function remove(id: string): Kit | null {
    const kit = getAll().find((k) => k.id === id) ?? null;
    if (!kit) return null;
    doc.transact(() => {
      adopt(tradeOf(kit));
      map.delete(PREFIX + id);
    }, KITS_ORIGIN);
    return kit;
  }

  function dump(): KitsDump {
    const own = TRADE_IDS.filter(isOwn);
    const others = own.filter((t) => t !== BASE_TRADE);
    return { own: isOwn(BASE_TRADE), ...(others.length ? { ownTrades: others } : {}), kits: own.flatMap((t) => get(t).kits.map(storedKit)) };
  }

  /**
   * Scala kopię: zestawy, których tu nie ma, dochodzą; istniejące zostają (bez nadpisywania). Gdy tutaj są jeszcze
   * przykładowe (nikt ich nie ruszał), wchodzi sama lista z kopii — inaczej przykładowe zajęłyby swoje id i zgubiły poprawki,
   * a usunięte by wróciły.
   */
  function mergeDump(raw: unknown): void {
    const d = (raw && typeof raw === "object" ? raw : {}) as Partial<KitsDump>;
    const own = new Set<TradeId>(Array.isArray(d.ownTrades) ? d.ownTrades.filter(isTradeId) : []);
    if (d.own === true) own.add(BASE_TRADE);
    if (own.size === 0 || !Array.isArray(d.kits)) return;
    const kits = d.kits.slice(0, KITS_MAX * TRADE_IDS.length).map(cleanKit).filter((k): k is Kit => !!k && own.has(tradeOf(k)));
    if (d.kits.length > 0 && kits.length === 0) return;
    doc.transact(() => {
      for (const t of own) map.set(ownKey(t), true);
      kits.forEach((k, i) => { if (!map.has(PREFIX + k.id)) map.set(PREFIX + k.id, { ...storedKit(k), order: Date.now() + i }); });
    }, KITS_ORIGIN);
  }

  return { get, getAll, subscribe, save, remove, dump, mergeDump };
}
