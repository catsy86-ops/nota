import * as Y from "yjs";
import { checkKeyDay, cleanCheckItems, cleanRecord, enterKey, isRecordKey, keepFrom, leaveKey, RECORD_KEYS, recordKey, type CheckItem, type CheckRecord } from "./entryCheck";
import { BASE_TRADE, TRADE_IDS, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Lista przed wejściem w Y.Doc notatek — synchronizacja, plik i kopia jak reszta danych. Mapa
 * `studyEntryCheck`: klucz `items` = własna lista punktów hydraulika (cała lista, ostatni zapis wygrywa),
 * `items:<branża>` = własna lista innej branży,
 * klucze `r␁budowa␁dzień` = odhaczenia dnia, `a␁budowa␁dzień` i `l␁budowa␁dzień` = godzina wejścia i wyjścia (ms,
 * 0 = cofnięte). Godziny są też w `r` dla starszej wersji; własny klucz ma pierwszeństwo. Osobno od `yStudy.ts`, bo ten moduł jest w paczce
 * startowej, a lista ładuje się dopiero z Dziennikiem.
 */

const ENTRY_CHECK_ORIGIN = "entry-check";
const itemsKey = (trade: TradeId) => (trade === BASE_TRADE ? "items" : `items:${trade}`);

export interface TradeCheckList {
  /** Punkty stałe: własne albo domyślne. */
  items: CheckItem[];
  /** Lista zmieniona przez użytkownika (nie domyślna). */
  custom: boolean;
}

export interface EntryCheckState {
  /** Lista każdej branży — budowa bierze listę swojej (`tradeOf`). */
  lists: Readonly<Record<TradeId, TradeCheckList>>;
  /** Odhaczenia po kluczu `recordKey(budowa, dzień)`. */
  records: ReadonlyMap<string, CheckRecord>;
}

interface EntryCheckDump {
  items?: CheckItem[];
  /** Własne listy pozostałych branż; brak = wszystkie domyślne. */
  tradeItems?: Partial<Record<TradeId, CheckItem[]>>;
  records: CheckRecord[];
}

export function createYEntryCheck(doc: Y.Doc) {
  const map = doc.getMap<unknown>("studyEntryCheck");
  let snapshot: EntryCheckState | null = null;
  const listeners = new Set<() => void>();
  map.observe(() => {
    snapshot = null;
    listeners.forEach((l) => l());
  });

  function get(): EntryCheckState {
    if (snapshot) return snapshot;
    const lists = Object.fromEntries(TRADE_IDS.map((trade) => {
      const own = cleanCheckItems(map.get(itemsKey(trade)));
      return [trade, { items: own ?? tradePack(trade).entryCheck.map((i) => ({ ...i })), custom: own !== undefined }];
    })) as Record<TradeId, TradeCheckList>;
    const records = new Map<string, CheckRecord>();
    for (const [k, v] of map.entries()) {
      if (!isRecordKey(k)) continue;
      const r = withPresence(cleanRecord(v));
      if (r && recordKey(r.site, r.day) === k) records.set(k, r);
    }
    snapshot = { lists, records };
    return snapshot;
  }

  /** Godziny z własnych kluczy zamiast tych z wpisu; brak klucza = dzień zapisany starszą wersją. */
  function withPresence(r: CheckRecord | null): CheckRecord | null {
    if (!r) return null;
    const own = (key: string, old: number | undefined) => {
      const v = map.get(key);
      return typeof v === "number" ? (v > 0 ? v : undefined) : old;
    };
    return cleanRecord({ ...r, at: own(enterKey(r.site, r.day), r.at), leftAt: own(leaveKey(r.site, r.day), r.leftAt) });
  }

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  /** Zapis odhaczeń dnia; przy okazji wypadają dni starsze niż `CHECK_KEEP_DAYS`. */
  function setRecord(record: CheckRecord): void {
    const clean = cleanRecord(record);
    if (!clean) return;
    const from = keepFrom(clean.day);
    const key = recordKey(clean.site, clean.day);
    // Pola z nowszej wersji aplikacji zostają — nadpisujemy tylko klucze znane tej wersji.
    const prev = map.get(key);
    const foreign = prev && typeof prev === "object"
      ? Object.fromEntries(Object.entries(prev as Record<string, unknown>).filter(([k]) => !RECORD_KEYS.includes(k)))
      : {};
    const known = get().records.get(key);
    doc.transact(() => {
      map.set(key, { ...foreign, ...clean });
      // Tylko godzina zmieniona tutaj: samo odhaczenie nie rusza wejścia ani wyjścia z drugiego telefonu.
      if (clean.at !== known?.at) map.set(enterKey(clean.site, clean.day), clean.at ?? 0);
      if (clean.leftAt !== known?.leftAt) map.set(leaveKey(clean.site, clean.day), clean.leftAt ?? 0);
      for (const [k, v] of Array.from(map.entries())) {
        const day = checkKeyDay(k);
        if (day !== null && (day < from || (isRecordKey(k) && !cleanRecord(v)))) map.delete(k);
      }
    }, ENTRY_CHECK_ORIGIN);
  }

  /** Własna lista punktów branży; `null` = wróć do domyślnej. */
  function setItems(items: readonly CheckItem[] | null, trade: TradeId = BASE_TRADE): void {
    doc.transact(() => {
      if (items === null) map.delete(itemsKey(trade));
      else map.set(itemsKey(trade), cleanCheckItems(items) ?? []);
    }, ENTRY_CHECK_ORIGIN);
  }

  function dump(): EntryCheckDump {
    const s = get();
    const others = TRADE_IDS.filter((t) => t !== BASE_TRADE && s.lists[t].custom);
    return {
      ...(s.lists[BASE_TRADE].custom ? { items: s.lists[BASE_TRADE].items } : {}),
      ...(others.length ? { tradeItems: Object.fromEntries(others.map((t) => [t, s.lists[t].items])) } : {}),
      records: [...s.records.values()],
    };
  }

  /** Scala kopię: lista punktów tylko, gdy tu jest domyślna; odhaczenia tylko brakujących dni. */
  function mergeDump(raw: unknown): void {
    const d = (raw && typeof raw === "object" ? raw : {}) as Partial<EntryCheckDump>;
    const items = TRADE_IDS.map((t) => [itemsKey(t), cleanCheckItems(t === BASE_TRADE ? d.items : d.tradeItems?.[t])] as const);
    const records = Array.isArray(d.records) ? d.records.slice(0, 5000).map(cleanRecord).filter((r): r is CheckRecord => !!r) : [];
    doc.transact(() => {
      for (const [key, list] of items) if (list && !map.has(key)) map.set(key, list);
      for (const r of records) {
        const k = recordKey(r.site, r.day);
        if (!map.has(k)) map.set(k, r);
      }
    }, ENTRY_CHECK_ORIGIN);
  }

  return { get, subscribe, setRecord, setItems, dump, mergeDump };
}
