import * as Y from "yjs";
import {
  cleanAlign, cleanBlockMap, cleanCalibration, cleanColors, cleanItem, cleanLayers, cleanMark, cleanPrices, cleanProject, cleanRoute, cleanSource, cleanSymbol, cleanText, isPlanId,
  storedColors, storedRoute, storedSymbol,
  PLAN_ITEMS_MAX, PLAN_MARKS_MAX, PLAN_PROJECTS_MAX, PLAN_PROJECTS_READ_MAX, PLAN_ROUTES_MAX, PLAN_SYMBOLS_MAX, PLAN_TEXTS_MAX,
  type AnalysisProject, type DetectedSymbol, type PlanColor, type PlanPrices, type PlanSource, type DetectedText, type MaterialItem, type PlanAlign, type SymbolType, type PlanMark, type PipeRoute, type PlanCalibration,
} from "./model";
import { PLANS_MAP } from "./planRefs";
import { mergeStored } from "@/lib/extraFields";

/**
 * Analizy planów w Y.Doc notatek — synchronizacja i kopia jak reszta danych. Jedna mapa `plans`,
 * każda encja pod własnym kluczem (wzór `yPoints.ts`):
 * `p␁pid` projekt, `c␁pid` kalibracja, `k␁pid` kolory warstw → instalacje, `r␁pid␁id` trasa, `t␁pid␁id` tekst OCR, `s␁pid␁id` symbol,
 * `i␁pid␁id` ręczna pozycja zestawienia, `a␁pid␁id` znacznik (pomiar, pinezka — P4/P5 planu końcowego), `m␁pid` ceny jednostkowe zestawienia (P1 planu rozwoju) i `x␁pid` źródło wektorowe (PDF,
 * P3 planu końcowego). Starsza wersja klucze `m` i `x` pomija przy odczycie, a przy usuwaniu analizy kasuje razem z resztą
 * (wszystkie klucze z `pid`). Wartość = zwykły obiekt; dwa urządzenia edytujące różne
 * trasy scalają się bez strat, ta sama trasa — ostatni zapis wygrywa. Kalibracja osobno od projektu,
 * żeby zmiana nazwy na telefonie nie nadpisała kalibracji z komputera.
 */

const PLANS_ORIGIN = "plans";
/** Scalanie kopii — osobny origin, więc nie trafia na stos „Cofnij”. */
const IMPORT_ORIGIN = "plans-import";
const SEP = "\u0001";

export type EntityKind = "r" | "t" | "s" | "i" | "a";
type EntityOf = { r: PipeRoute; t: DetectedText; s: DetectedSymbol; i: MaterialItem; a: PlanMark };

const CLEAN: { [K in EntityKind]: (v: unknown) => EntityOf[K] | null } = { r: cleanRoute, t: cleanText, s: cleanSymbol, i: cleanItem, a: cleanMark };
/** Kształt do zapisu: elektryka tak, żeby starsza wersja jej nie zgubiła (E9). */
const STORED: { [K in EntityKind]?: (e: EntityOf[K]) => EntityOf[K] } = { r: storedRoute, s: storedSymbol };
const toMap = <K extends EntityKind>(kind: K, e: EntityOf[K]): EntityOf[K] => STORED[kind]?.(e) ?? e;
const LIMIT: Record<EntityKind, number> = { r: PLAN_ROUTES_MAX, t: PLAN_TEXTS_MAX, s: PLAN_SYMBOLS_MAX, i: PLAN_ITEMS_MAX, a: PLAN_MARKS_MAX };

export interface PlanData {
  project: AnalysisProject;
  calibration: PlanCalibration | null;
  /** Kolory warstw przypisane do instalacji (`k␁pid`). */
  colors: PlanColor[];
  /** Ceny jednostkowe zestawienia (`m␁pid`), wymieniane w całości jak kolory. */
  prices: PlanPrices;
  /** Źródło wektorowe (`x␁pid`), gdy analiza powstała z PDF; raster `project.image` to jego podgląd. */
  source: PlanSource | null;
  /** Ukryte warstwy DXF (`l␁pid`); `null` — domyślne z pliku. */
  layers: string[] | null;
  /** Wyrównanie do porównania z inną wersją (`v␁pid`, P7). */
  align: PlanAlign | null;
  /** Mapowanie bloków DXF na symbole (`b␁pid`, P8). */
  blocks: Record<string, SymbolType> | null;
  routes: PipeRoute[];
  texts: DetectedText[];
  symbols: DetectedSymbol[];
  items: MaterialItem[];
  /** Znaczniki (`a␁pid␁id`): zapisane pomiary (P4), pinezki i adnotacje (P5). */
  marks: PlanMark[];
  /** Ostatnia zmiana czegokolwiek w analizie (projekt albo encja) — do sortowania listy. */
  lastEdit: number;
}

/** Wszystko, co należy do analizy — do „Cofnij” po usunięciu i do kopii. */
export type PlanEntries = Record<string, unknown>;

interface PlansDump {
  entries: PlanEntries;
}

const projectKey = (pid: string) => ["p", pid].join(SEP);
const calKey = (pid: string) => ["c", pid].join(SEP);
const colorsKey = (pid: string) => ["k", pid].join(SEP);
const pricesKey = (pid: string) => ["m", pid].join(SEP);
const sourceKey = (pid: string) => ["x", pid].join(SEP);
const layersKey = (pid: string) => ["l", pid].join(SEP);
const alignKey = (pid: string) => ["v", pid].join(SEP);
const blocksKey = (pid: string) => ["b", pid].join(SEP);
/** Klucze analizy bez trzeciej części (projekt, kalibracja, kolory, ceny, źródło). */
const TWO_PART = new Set(["p", "c", "k", "m", "x", "l", "v", "b"]);
const entityKey = (kind: EntityKind, pid: string, id: string) => [kind, pid, id].join(SEP);

const LIST_OF: Record<EntityKind, "routes" | "texts" | "symbols" | "items" | "marks"> = { r: "routes", t: "texts", s: "symbols", i: "items", a: "marks" };

/**
 * D1.1: znane pola wpisów mapy `plans` — nieznane (z nowszej wersji) przechodzą przez zapis (`mergeStored`).
 * Kolory to tablica wymieniana w całości, bez pól do zachowania.
 */
const PROJECT_KEYS = ["id", "name", "siteId", "wastePct", "series", "rev", "image", "work", "status", "createdAt", "updatedAt"];
const CAL_KEYS = ["a", "b", "meters", "at"];
const ENTITY_KEYS: Record<EntityKind, readonly string[]> = {
  r: ["id", "system", "diameterMm", "pts", "source", "confidence", "verified", "estimate", "label", "at", "sys", "cable"],
  t: ["id", "raw", "text", "box", "confidence", "verified", "at"],
  s: ["id", "type", "x", "y", "system", "confidence", "manual", "verified", "at", "sys", "el"],
  a: ["id", "type", "pts", "shape", "text", "color", "entryId", "at"],
  i: ["id", "category", "description", "system", "diameterMm", "quantity", "unit", "verified", "at"],
};

export function createYPlans(doc: Y.Doc) {
  const map = doc.getMap<unknown>(PLANS_MAP);
  let snapshot: { byId: Map<string, PlanData>; list: PlanData[] } | null = null;
  const listeners = new Set<() => void>();
  map.observe(() => {
    snapshot = null;
    listeners.forEach((l) => l());
  });
  // Cofanie zmian z tego urządzenia (zmiany z innych przychodzą bez origin i nie są cofane).
  // Kilka zapisów w 400 ms to jeden krok (np. przeciągnięcie punktu trasy).
  const undo = new Y.UndoManager(map, { trackedOrigins: new Set([PLANS_ORIGIN]), captureTimeout: 400 });
  const undoListeners = new Set<() => void>();
  const undoChanged = () => undoListeners.forEach((l) => l());
  for (const ev of ["stack-item-added", "stack-item-popped", "stack-cleared"] as const) undo.on(ev, undoChanged);

  function read() {
    if (snapshot) return snapshot;
    const byId = new Map<string, PlanData>();
    const cals = new Map<string, PlanCalibration>();
    const colors = new Map<string, PlanColor[]>();
    const prices = new Map<string, PlanPrices>();
    const sources = new Map<string, PlanSource>();
    const layerSets = new Map<string, string[]>();
    const aligns = new Map<string, PlanAlign>();
    const blockMaps = new Map<string, Record<string, SymbolType>>();
    const entities: [EntityKind, string, string, unknown][] = [];
    for (const [k, v] of map.entries()) {
      const parts = k.split(SEP);
      const [kind, pid, id] = parts;
      // Tylko kanoniczne klucze (przegląd D2): wpis pod `r␁pid␁id␁x` byłby nieusuwalny przez `remove`.
      if (!pid || parts.length !== (TWO_PART.has(kind) ? 2 : 3)) continue;
      if (kind === "p") {
        const p = cleanProject(v);
        if (p && p.id === pid) byId.set(pid, { project: p, calibration: null, colors: [], prices: {}, source: null, layers: null, align: null, blocks: null, routes: [], texts: [], symbols: [], items: [], marks: [], lastEdit: p.updatedAt });
      } else if (kind === "c") {
        const c = cleanCalibration(v);
        if (c) cals.set(pid, c);
      } else if (kind === "k") {
        colors.set(pid, cleanColors(v));
      } else if (kind === "m") {
        prices.set(pid, cleanPrices(v));
      } else if (kind === "x") {
        const s = cleanSource(v);
        if (s) sources.set(pid, s);
      } else if (kind === "l") {
        const l = cleanLayers(v);
        if (l) layerSets.set(pid, l);
      } else if (kind === "v") {
        const a = cleanAlign(v);
        if (a) aligns.set(pid, a);
      } else if (kind === "b") {
        const b = cleanBlockMap(v);
        if (b) blockMaps.set(pid, b);
      } else if ((kind === "r" || kind === "t" || kind === "s" || kind === "i" || kind === "a") && id) {
        entities.push([kind, pid, id, v]);
      }
    }
    // Limit analiz PRZED dołączaniem encji (przegląd D3): obce dane z tysiącami projektów nie przeliczają
    // wszystkich tras przy każdej zmianie — zostaje 200 ostatnio zmienianych.
    if (byId.size > PLAN_PROJECTS_READ_MAX) {
      const keep = new Set([...byId.values()].sort((a, b) => b.project.updatedAt - a.project.updatedAt).slice(0, PLAN_PROJECTS_READ_MAX).map((d) => d.project.id));
      for (const pid of [...byId.keys()]) if (!keep.has(pid)) byId.delete(pid);
    }
    for (const [pid, c] of colors) { const d = byId.get(pid); if (d) d.colors = c; }
    for (const [pid, c] of prices) { const d = byId.get(pid); if (d) d.prices = c; }
    for (const [pid, s] of sources) { const d = byId.get(pid); if (d) d.source = s; }
    for (const [pid, l] of layerSets) { const d = byId.get(pid); if (d) d.layers = l; }
    for (const [pid, a] of aligns) { const d = byId.get(pid); if (d) d.align = a; }
    for (const [pid, b] of blockMaps) { const d = byId.get(pid); if (d) d.blocks = b; }
    for (const [pid, c] of cals) {
      const d = byId.get(pid);
      if (d) { d.calibration = c; d.lastEdit = Math.max(d.lastEdit, c.at); }
    }
    // Sieroty (encja analizy usuniętej na drugim urządzeniu) nie są pokazywane.
    for (const [kind, pid, id, v] of entities) {
      const d = byId.get(pid);
      if (!d) continue;
      const e = CLEAN[kind](v);
      if (!e || e.id !== id) continue;
      const list = d[LIST_OF[kind]] as { at: number }[];
      if (list.length >= LIMIT[kind]) continue;
      list.push(e);
      d.lastEdit = Math.max(d.lastEdit, e.at);
    }
    for (const d of byId.values()) for (const k of ["routes", "texts", "symbols", "items"] as const) (d[k] as { at: number; id: string }[]).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    const list = [...byId.values()].sort((a, b) => b.lastEdit - a.lastEdit);
    snapshot = { byId, list };
    return snapshot;
  }

  const list = (): PlanData[] => read().list;
  const get = (pid: string): PlanData | null => read().byId.get(pid) ?? null;

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  /**
   * Nowa analiza; `false` = odrzucona (limit, zły kształt). `source` (PDF) zapisuje się w tej samej transakcji — drugie
   * urządzenie nie zobaczy analizy bez źródła; źródło niezgodne z `cleanSource` jest pomijane (analiza z samego rastra).
   */
  function createProject(project: AnalysisProject, source?: PlanSource): boolean {
    const p = cleanProject(project);
    if (!p || get(p.id) || list().length >= PLAN_PROJECTS_MAX) return false;
    const s = source ? cleanSource(source) : null;
    doc.transact(() => {
      map.set(projectKey(p.id), p);
      if (s) map.set(sourceKey(p.id), s);
    }, PLANS_ORIGIN);
    return true;
  }

  /** Zmiana pól projektu (nazwa, status, budowa, zapas); obraz i daty utworzenia zostają. */
  function updateProject(pid: string, patch: Partial<Pick<AnalysisProject, "name" | "status" | "siteId" | "wastePct" | "series" | "rev">>, now = Date.now()): boolean {
    const cur = get(pid)?.project;
    if (!cur) return false;
    const next = { ...cur, ...patch, updatedAt: Math.max(now, cur.createdAt) };
    if ("siteId" in patch && !patch.siteId) delete next.siteId;
    if ("wastePct" in patch && !patch.wastePct) delete next.wastePct;
    const p = cleanProject(next);
    if (!p) return false;
    doc.transact(() => map.set(projectKey(pid), mergeStored(p, map.get(projectKey(pid)), PROJECT_KEYS)), PLANS_ORIGIN);
    return true;
  }

  function setCalibration(pid: string, cal: PlanCalibration | null): boolean {
    if (!get(pid)) return false;
    if (cal === null) { doc.transact(() => map.delete(calKey(pid)), PLANS_ORIGIN); return true; }
    const c = cleanCalibration(cal);
    if (!c) return false;
    doc.transact(() => map.set(calKey(pid), mergeStored(c, map.get(calKey(pid)), CAL_KEYS)), PLANS_ORIGIN);
    return true;
  }

  /** Kolory warstw → instalacje (cała lista naraz; pusta lista usuwa klucz). */
  function setColors(pid: string, list: PlanColor[]): boolean {
    if (!get(pid)) return false;
    const clean = cleanColors(list);
    doc.transact(() => { if (clean.length) map.set(colorsKey(pid), storedColors(clean)); else map.delete(colorsKey(pid)); }, PLANS_ORIGIN);
    return true;
  }

  /** Ceny jednostkowe (cała lista naraz; pusta usuwa klucz). */
  function setPrices(pid: string, next: PlanPrices): boolean {
    if (!get(pid)) return false;
    const clean = cleanPrices(next);
    doc.transact(() => { if (Object.keys(clean).length) map.set(pricesKey(pid), clean); else map.delete(pricesKey(pid)); }, PLANS_ORIGIN);
    return true;
  }

  /** Ukryte warstwy DXF (P6); `null` — powrót do domyślnych z pliku. */
  function setLayers(pid: string, hidden: string[] | null): boolean {
    if (!get(pid)) return false;
    const clean = hidden ? cleanLayers({ hidden }) : null;
    doc.transact(() => { if (clean) map.set(layersKey(pid), { hidden: clean }); else map.delete(layersKey(pid)); }, PLANS_ORIGIN);
    return true;
  }

  /** Wyrównanie do porównania (P7); `null` usuwa. */
  function setAlign(pid: string, align: PlanAlign | null): boolean {
    if (!get(pid)) return false;
    const clean = align ? cleanAlign(align) : null;
    doc.transact(() => { if (clean) map.set(alignKey(pid), clean); else map.delete(alignKey(pid)); }, PLANS_ORIGIN);
    return true;
  }

  /** Mapowanie bloków na symbole (P8); `null` usuwa. */
  function setBlocks(pid: string, blocks: Record<string, SymbolType> | null): boolean {
    if (!get(pid)) return false;
    const clean = blocks ? cleanBlockMap({ map: blocks }) : null;
    doc.transact(() => { if (clean && Object.keys(clean).length) map.set(blocksKey(pid), { map: clean }); else map.delete(blocksKey(pid)); }, PLANS_ORIGIN);
    return true;
  }

  /** Zapis encji (nowej albo zmienionej); `false` = odrzucona (limit, zły kształt, brak analizy). */
  function save<K extends EntityKind>(kind: K, pid: string, entity: EntityOf[K]): boolean {
    const d = get(pid);
    const e = CLEAN[kind](entity);
    if (!d || !e) return false;
    const list = d[LIST_OF[kind]] as { id: string }[];
    if (!list.some((x) => x.id === e.id) && list.length >= LIMIT[kind]) return false;
    doc.transact(() => map.set(entityKey(kind, pid, e.id), mergeStored(toMap(kind, e), map.get(entityKey(kind, pid, e.id)), ENTITY_KEYS[kind])), PLANS_ORIGIN);
    return true;
  }

  function remove<K extends EntityKind>(kind: K, pid: string, id: string): EntityOf[K] | null {
    const list = (get(pid)?.[LIST_OF[kind]] ?? []) as EntityOf[K][];
    const e = list.find((x) => x.id === id) ?? null;
    if (e) doc.transact(() => map.delete(entityKey(kind, pid, id)), PLANS_ORIGIN);
    return e;
  }

  /** Klucze i wartości analizy (projekt, kalibracja, encje). */
  function entriesOf(pid: string): PlanEntries {
    const out: PlanEntries = {};
    for (const [k, v] of map.entries()) {
      const [, p] = k.split(SEP);
      if (p === pid) out[k] = v;
    }
    return out;
  }

  /** Usuwa analizę ze wszystkim w jednej transakcji; zwraca wpisy do „Cofnij”. */
  function removeProject(pid: string): PlanEntries | null {
    if (!get(pid)) return null;
    const entries = entriesOf(pid);
    doc.transact(() => { for (const k of Object.keys(entries)) map.delete(k); }, PLANS_ORIGIN);
    return entries;
  }

  /** Wpisy (z „Cofnij” albo z kopii) wracają przez `clean*` — tylko znane klucze i kształty. */
  function restore(entries: PlanEntries, onlyMissing = false, origin: string = PLANS_ORIGIN): void {
    doc.transact(() => {
      // Limit analiz także przy scalaniu kopii (przegląd D3): nowe projekty tylko do 200 łącznie, żeby kopia wróciła cała.
      let projects = list().length;
      for (const [k, v] of Object.entries(entries)) {
        if (onlyMissing && map.has(k)) continue;
        const parts = k.split(SEP);
        const [kind, pid, id] = parts;
        if (!isPlanId(pid) || parts.length !== (TWO_PART.has(kind) ? 2 : 3)) continue;
        if (kind === "p" && !get(pid)) { if (projects >= PLAN_PROJECTS_READ_MAX) continue; projects++; }
        if (kind === "p") { const p = cleanProject(v); if (p && p.id === pid && !id) map.set(k, p); }
        else if (kind === "c") { const c = cleanCalibration(v); if (c && !id) map.set(k, c); }
        else if (kind === "k") { const c = cleanColors(v); if (c.length && !id) map.set(k, storedColors(c)); }
        else if (kind === "m") { const c = cleanPrices(v); if (Object.keys(c).length && !id) map.set(k, c); }
        else if (kind === "x") { const s = cleanSource(v); if (s && !id) map.set(k, s); }
        else if (kind === "l") { const l = cleanLayers(v); if (l && !id) map.set(k, { hidden: l }); }
        else if (kind === "v") { const a = cleanAlign(v); if (a && !id) map.set(k, a); }
        else if (kind === "b") { const b = cleanBlockMap(v); if (b && !id) map.set(k, { map: b }); }
        else if ((kind === "r" || kind === "t" || kind === "s" || kind === "i" || kind === "a") && isPlanId(id)) {
          const e = CLEAN[kind](v);
          if (e && e.id === id) map.set(k, toMap(kind, e));
        }
      }
    }, origin);
  }

  function dump(): PlansDump {
    const entries: PlanEntries = {};
    for (const d of list()) Object.assign(entries, entriesOf(d.project.id));
    return { entries };
  }

  /** Scala kopię: wpisy, których tu nie ma, dochodzą; istniejące zostają (jak `kits`/`points`). */
  function mergeDump(raw: unknown): void {
    const entries = (raw as Partial<PlansDump> | null)?.entries;
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) return;
    restore(entries as PlanEntries, true, IMPORT_ORIGIN);
  }

  const history = {
    undo: () => { undo.undo(); },
    redo: () => { undo.redo(); },
    /** Nowy stos przy otwarciu analizy — „Cofnij” nie sięga do innej analizy. */
    clear: () => { undo.clear(); },
    /** Kończy bieżący krok: następny zapis to osobna pozycja „Cofnij”. */
    stop: () => { undo.stopCapturing(); },
    canUndo: () => undo.undoStack.length > 0,
    canRedo: () => undo.redoStack.length > 0,
    subscribe: (cb: () => void) => { undoListeners.add(cb); return () => { undoListeners.delete(cb); }; },
  };

  return { list, get, subscribe, history, createProject, updateProject, setCalibration, setColors, setPrices, setLayers, setAlign, setBlocks, save, remove, removeProject, restore, dump, mergeDump };
}

