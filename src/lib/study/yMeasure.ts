import * as Y from "yjs";
import { blankCircuit, blankHead, byCircuitOrder, CIRCUITS_MAX, cleanCircuit, cleanMeasureHead, isMeasureId, type CircuitTest, type MeasureHead, type SiteMeasure } from "./measure";
import { mergeStored } from "@/lib/extraFields";

/**
 * Pomiary instalacji elektrycznej w Y.Doc notatek — synchronizacja i kopia jak reszta danych. Mapa `studyMeasure`:
 * `c␁budowa␁id` = obwód, `h␁budowa` = nagłówek protokołu z podpisem. Obwód pod własnym kluczem, więc dwa telefony
 * mierzące różne obwody scalają się bez strat; ten sam obwód (i nagłówek) — ostatni zapis wygrywa.
 * Osobno od `yStudy.ts` (paczka startowa) — ładuje się z kartą budowy.
 */

const MEASURE_ORIGIN = "measure";
const SEP = "\u0001";
const circuitKey = (site: string, id: string) => ["c", site, id].join(SEP);
const headKey = (site: string) => ["h", site].join(SEP);

// D1.1: pola nowszej wersji obwodu i nagłówka zostają przy zapisie na tej.
const CIRCUIT_KNOWN = ["id", "order", "name", "protection", "cable", "rcdGroup", "rcdType", "pe", "iso", "isoOver", "loop", "rcdMa", "rcdMs", "polarity", "verdict", "note", "photo"] as const satisfies readonly (keyof CircuitTest)[];
const HEAD_KNOWN = ["date", "person", "license", "meter", "grid", "isoVolts", "visual", "visualNote", "signature"] as const satisfies readonly (keyof MeasureHead)[];

const EMPTY: SiteMeasure = { circuits: [], head: {} };
/** Budowy z jednej kopii — plik nie rozdmie dokumentu (D4). */
const SITES_MAX = 500;

/** Usunięty obwód do „Cofnij”: surowa wartość, żeby pola nowszej wersji też wróciły. */
export interface RemovedCircuit {
  circuit: CircuitTest;
  raw: unknown;
}

/** Protokół sprzed „Zrób nowy protokół” do „Cofnij”: surowe wpisy mapy, więc podpis i pola nowszej wersji wracają bez zmian. */
export type RemovedProtocol = readonly (readonly [key: string, raw: unknown])[];

interface MeasureDump {
  sites: Record<string, { circuits: unknown[]; head?: unknown }>;
}

export function createYMeasure(doc: Y.Doc) {
  const map = doc.getMap<unknown>("studyMeasure");
  let snapshot: ReadonlyMap<string, SiteMeasure> | null = null;
  const listeners = new Set<() => void>();
  map.observe(() => {
    snapshot = null;
    listeners.forEach((l) => l());
  });

  /** Pomiary wszystkich budów; ta sama mapa do następnej zmiany (podpowiedź nagłówka z innych budów). */
  function all(): ReadonlyMap<string, SiteMeasure> {
    if (snapshot) return snapshot;
    const out = new Map<string, SiteMeasure>();
    const of = (site: string) => { let s = out.get(site); if (!s) { s = { circuits: [], head: {} }; out.set(site, s); } return s; };
    for (const [k, v] of map.entries()) {
      const [kind, site, id] = k.split(SEP);
      if (!site) continue;
      if (kind === "c" && id) { const c = cleanCircuit(v); if (c && c.id === id) of(site).circuits.push(c); }
      else if (kind === "h" && id === undefined) of(site).head = cleanMeasureHead(v);
    }
    for (const s of out.values()) s.circuits.sort(byCircuitOrder);
    snapshot = out;
    return out;
  }

  const get = (site: string): SiteMeasure => all().get(site) ?? EMPTY;

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  const writeCircuit = (site: string, c: CircuitTest) => map.set(circuitKey(site, c.id), mergeStored(c, map.get(circuitKey(site, c.id)), CIRCUIT_KNOWN));

  /** Zapis obwodów (nowych i zmienionych) w jednej transakcji; zwraca liczbę zapisanych — reszta ponad limit albo zła. */
  function saveCircuits(site: string, list: readonly CircuitTest[]): number {
    if (!isMeasureId(site)) return 0;
    let count = get(site).circuits.length;
    let saved = 0;
    doc.transact(() => {
      for (const raw of list) {
        const c = cleanCircuit(raw);
        if (!c) continue;
        const isNew = !map.has(circuitKey(site, c.id));
        if (isNew && count >= CIRCUITS_MAX) continue;
        if (isNew) count++;
        writeCircuit(site, c);
        saved++;
      }
    }, MEASURE_ORIGIN);
    return saved;
  }

  /** Zmiana pól obwodu na bieżącej wartości; `undefined` w `patch` usuwa pole. `false` = obwodu już nie ma albo zła nazwa. */
  function patchCircuit(site: string, id: string, patch: Partial<Omit<CircuitTest, "id">>): boolean {
    const prev = get(site).circuits.find((c) => c.id === id);
    const next = prev && cleanCircuit({ ...prev, ...patch });
    if (!next) return false;
    doc.transact(() => writeCircuit(site, next), MEASURE_ORIGIN);
    return true;
  }

  function removeCircuit(site: string, id: string): RemovedCircuit | null {
    const circuit = get(site).circuits.find((c) => c.id === id);
    if (!circuit) return null;
    const raw = map.get(circuitKey(site, id));
    doc.transact(() => map.delete(circuitKey(site, id)), MEASURE_ORIGIN);
    return { circuit, raw };
  }

  /** „Cofnij” usunięcia; `false` = limit obwodów zapełnił się w międzyczasie. */
  function restoreCircuit(site: string, { circuit, raw }: RemovedCircuit): boolean {
    const key = circuitKey(site, circuit.id);
    if (map.has(key)) return true;
    if (get(site).circuits.length >= CIRCUITS_MAX) return false;
    doc.transact(() => map.set(key, raw), MEASURE_ORIGIN);
    return true;
  }

  /** Zmiana pól nagłówka na bieżącej wartości; `undefined` w `patch` usuwa pole. Pusty nagłówek znika z mapy. */
  function patchHead(site: string, patch: Partial<MeasureHead>): void {
    if (!isMeasureId(site)) return;
    const next = mergeStored(cleanMeasureHead({ ...get(site).head, ...patch }), map.get(headKey(site)), HEAD_KNOWN);
    doc.transact(() => { if (Object.keys(next).length > 0) map.set(headKey(site), next); else map.delete(headKey(site)); }, MEASURE_ORIGIN);
  }

  /** Nowy protokół z tych samych obwodów, w jednej transakcji; `null` = budowa nie ma obwodów. */
  function resetProtocol(site: string): RemovedProtocol | null {
    const { circuits, head } = get(site);
    if (circuits.length === 0) return null;
    const removed = [...circuits.map((c) => circuitKey(site, c.id)), headKey(site)].flatMap((k) => (map.has(k) ? [[k, map.get(k)] as const] : []));
    doc.transact(() => {
      for (const c of circuits) writeCircuit(site, cleanCircuit(blankCircuit(c))!);
      const next = mergeStored(blankHead(head), map.get(headKey(site)), HEAD_KNOWN);
      if (Object.keys(next).length > 0) map.set(headKey(site), next); else map.delete(headKey(site));
    }, MEASURE_ORIGIN);
    return removed;
  }

  /** „Cofnij” dla `resetProtocol`: całość, bez limitu obwodów — podpisane wyniki są ważniejsze. */
  const restoreProtocol = (removed: RemovedProtocol) => doc.transact(() => { for (const [k, raw] of removed) map.set(k, raw); }, MEASURE_ORIGIN);

  /** Zrzut do kopii: pola znane po czyszczeniu, nieznane (z nowszej wersji) obok nich. */
  function dump(): MeasureDump {
    const sites = [...all()].map(([site, m]) => {
      const head = mergeStored(m.head, map.get(headKey(site)), HEAD_KNOWN);
      return [site, {
        circuits: m.circuits.map((c) => mergeStored(c, map.get(circuitKey(site, c.id)), CIRCUIT_KNOWN)),
        ...(Object.keys(head).length > 0 ? { head } : {}),
      }] as const;
    });
    return { sites: Object.fromEntries(sites) };
  }

  /** Scala kopię: obwody i nagłówki, których tu nie ma, dochodzą do limitu; istniejące zostają. */
  function mergeDump(raw: unknown): void {
    const sites = (raw as Partial<MeasureDump> | null)?.sites;
    if (!sites || typeof sites !== "object") return;
    doc.transact(() => {
      for (const [site, data] of Object.entries(sites).slice(0, SITES_MAX)) {
        if (!isMeasureId(site) || !data || typeof data !== "object") continue;
        let count = get(site).circuits.length;
        for (const v of (Array.isArray(data.circuits) ? data.circuits : []).slice(0, CIRCUITS_MAX)) {
          const c = cleanCircuit(v);
          if (!c || count >= CIRCUITS_MAX || map.has(circuitKey(site, c.id))) continue;
          map.set(circuitKey(site, c.id), mergeStored(c, v, CIRCUIT_KNOWN));
          count++;
        }
        const head = mergeStored(cleanMeasureHead(data.head), data.head, HEAD_KNOWN);
        if (Object.keys(head).length > 0 && !map.has(headKey(site))) map.set(headKey(site), head);
      }
    }, MEASURE_ORIGIN);
  }

  return { all, get, subscribe, saveCircuits, patchCircuit, removeCircuit, restoreCircuit, patchHead, resetProtocol, restoreProtocol, dump, mergeDump };
}
