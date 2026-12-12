import * as Y from "yjs";
import { cleanCanvas, cleanEdge, cleanNode, type CanvasData, type CanvasEdge, type CanvasNode } from "./model";

/**
 * Faza 8: kanwy w dokumencie Yjs. Mapa `canvases`: id kanwy → `Y.Map` z polami `name`, `createdAt`, `updatedAt`
 * oraz `nodes` i `edges` (id → `Y.Map` z polami węzła/krawędzi). Każde pole to osobny klucz, więc przesunięcie karty
 * na jednym urządzeniu i zmiana jej tekstu na drugim scalają się bez konfliktu, a pole nowszej wersji przeżywa
 * zapis starszej (spis map: `EXEMPT`). Odczyt zawsze przez `cleanNode`/`cleanEdge`.
 */

export const CANVASES_MAP = "canvases";
/** Origin zapisów z kanwy — śledzi go `Y.UndoManager` (Cofnij/Ponów tylko własnych zmian, nie z synchronizacji). */
export const CANVAS_ORIGIN = "canvas-local";

type YRecord = Y.Map<unknown>;

export interface CanvasMeta { id: string; name: string; createdAt: number; updatedAt: number; nodes: number }

const canvases = (doc: Y.Doc) => doc.getMap<YRecord>(CANVASES_MAP);
const child = (c: YRecord, key: "nodes" | "edges"): Y.Map<YRecord> | null => {
  const m = c.get(key);
  return m instanceof Y.Map ? (m as Y.Map<YRecord>) : null;
};
const plain = (m: YRecord): Record<string, unknown> => Object.fromEntries(m.entries());

export function listCanvases(doc: Y.Doc): CanvasMeta[] {
  const out: CanvasMeta[] = [];
  canvases(doc).forEach((c, id) => {
    if (!(c instanceof Y.Map)) return;
    const name = c.get("name");
    out.push({
      id,
      name: typeof name === "string" && name.trim() ? name : "Kanwa bez nazwy",
      createdAt: Number(c.get("createdAt")) || 0,
      updatedAt: Number(c.get("updatedAt")) || 0,
      nodes: child(c, "nodes")?.size ?? 0,
    });
  });
  // Kolejność od założenia — zakładki nie skaczą przy każdej zmianie na kanwie.
  return out.sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name, "pl"));
}

export function readCanvas(doc: Y.Doc, id: string): CanvasData | null {
  const c = canvases(doc).get(id);
  if (!(c instanceof Y.Map)) return null;
  const nodes: CanvasNode[] = [];
  child(c, "nodes")?.forEach((m, nodeId) => {
    if (!(m instanceof Y.Map)) return;
    const n = cleanNode({ ...plain(m), id: nodeId });
    if (n) nodes.push(n);
  });
  // Grupy pod spodem, potem reszta — kolejność rysowania nie zależy od kolejności kluczy w mapie.
  nodes.sort((a, b) => Number(b.type === "group") - Number(a.type === "group") || (a.id < b.id ? -1 : 1));
  const ids = new Set(nodes.map((n) => n.id));
  const edges: CanvasEdge[] = [];
  child(c, "edges")?.forEach((m, edgeId) => {
    if (!(m instanceof Y.Map)) return;
    const e = cleanEdge({ ...plain(m), id: edgeId }, ids);
    if (e) edges.push(e);
  });
  return { nodes, edges };
}

/** Zapisuje tylko pola, które się zmieniły; brakujące pola opcjonalne usuwa (nieznane pola nowszej wersji zostają). */
function writeFields(m: YRecord, fields: Record<string, unknown>, known: readonly string[]) {
  for (const [k, v] of Object.entries(fields)) {
    if (k === "id") continue;
    if (v === undefined) { if (m.has(k)) m.delete(k); }
    else if (m.get(k) !== v) m.set(k, v);
  }
  for (const k of known) if (!(k in fields) && m.has(k)) m.delete(k);
}
const NODE_OPTIONAL = ["color", "label", "text", "noteId", "url"] as const;
const EDGE_OPTIONAL = ["fromSide", "toSide", "fromEnd", "toEnd", "color", "label"] as const;

function touch(c: YRecord, now: number) { c.set("updatedAt", now); }

export function createCanvas(doc: Y.Doc, name: string, data: CanvasData = { nodes: [], edges: [] }, id: string = crypto.randomUUID(), now = Date.now(), createdAt = now): string {
  doc.transact(() => {
    const c = new Y.Map<unknown>();
    c.set("name", name.trim().slice(0, 120) || "Kanwa bez nazwy");
    c.set("createdAt", createdAt);
    c.set("updatedAt", now);
    const nodes = new Y.Map<YRecord>();
    const edges = new Y.Map<YRecord>();
    for (const n of data.nodes) { const m = new Y.Map<unknown>(); writeFields(m, n as unknown as Record<string, unknown>, []); nodes.set(n.id, m); }
    for (const e of data.edges) { const m = new Y.Map<unknown>(); writeFields(m, e as unknown as Record<string, unknown>, []); edges.set(e.id, m); }
    c.set("nodes", nodes);
    c.set("edges", edges);
    canvases(doc).set(id, c);
  }, CANVAS_ORIGIN);
  return id;
}

export function renameCanvas(doc: Y.Doc, id: string, name: string, now = Date.now()): void {
  const c = canvases(doc).get(id);
  if (!(c instanceof Y.Map)) return;
  doc.transact(() => { c.set("name", name.trim().slice(0, 120) || "Kanwa bez nazwy"); touch(c, now); }, CANVAS_ORIGIN);
}

export function deleteCanvas(doc: Y.Doc, id: string): void {
  doc.transact(() => { canvases(doc).delete(id); }, CANVAS_ORIGIN);
}

/** Dodaje albo zastępuje węzły (cały kształt każdego z nich). */
export function upsertNodes(doc: Y.Doc, canvasId: string, nodes: CanvasNode[], now = Date.now()): void {
  const c = canvases(doc).get(canvasId);
  const map = c instanceof Y.Map ? child(c, "nodes") : null;
  if (!c || !map) return;
  doc.transact(() => {
    for (const n of nodes) {
      let m = map.get(n.id);
      if (!(m instanceof Y.Map)) { m = new Y.Map<unknown>(); map.set(n.id, m); }
      writeFields(m, n as unknown as Record<string, unknown>, NODE_OPTIONAL);
    }
    touch(c, now);
  }, CANVAS_ORIGIN);
}

/** Zmienia wybrane pola węzłów (przesunięcie, rozmiar, tekst) — bez dotykania reszty, więc scala się z innymi zmianami. */
export function patchNodes(doc: Y.Doc, canvasId: string, patches: { id: string; fields: Partial<Record<"x" | "y" | "width" | "height" | "text" | "label" | "color" | "url", unknown>> }[], now = Date.now()): void {
  const c = canvases(doc).get(canvasId);
  const map = c instanceof Y.Map ? child(c, "nodes") : null;
  if (!c || !map) return;
  doc.transact(() => {
    for (const { id, fields } of patches) {
      const m = map.get(id);
      if (m instanceof Y.Map) writeFields(m, fields, []);
    }
    touch(c, now);
  }, CANVAS_ORIGIN);
}

/** Usuwa węzły razem z krawędziami, które ich dotyczą. */
export function removeNodes(doc: Y.Doc, canvasId: string, ids: string[], now = Date.now()): void {
  const c = canvases(doc).get(canvasId);
  if (!(c instanceof Y.Map)) return;
  const nodes = child(c, "nodes");
  const edges = child(c, "edges");
  const gone = new Set(ids);
  doc.transact(() => {
    for (const id of ids) nodes?.delete(id);
    edges?.forEach((m, id) => { if (m instanceof Y.Map && (gone.has(String(m.get("fromNode"))) || gone.has(String(m.get("toNode"))))) edges.delete(id); });
    touch(c, now);
  }, CANVAS_ORIGIN);
}

export function upsertEdges(doc: Y.Doc, canvasId: string, edges: CanvasEdge[], now = Date.now()): void {
  const c = canvases(doc).get(canvasId);
  const map = c instanceof Y.Map ? child(c, "edges") : null;
  if (!c || !map) return;
  doc.transact(() => {
    for (const e of edges) {
      let m = map.get(e.id);
      if (!(m instanceof Y.Map)) { m = new Y.Map<unknown>(); map.set(e.id, m); }
      writeFields(m, e as unknown as Record<string, unknown>, EDGE_OPTIONAL);
    }
    touch(c, now);
  }, CANVAS_ORIGIN);
}

export function removeEdges(doc: Y.Doc, canvasId: string, ids: string[], now = Date.now()): void {
  const c = canvases(doc).get(canvasId);
  const map = c instanceof Y.Map ? child(c, "edges") : null;
  if (!c || !map) return;
  doc.transact(() => { for (const id of ids) map.delete(id); touch(c, now); }, CANVAS_ORIGIN);
}

/** Cofnij/Ponów jednej kanwy: tylko zmiany z tego urządzenia (origin {@link CANVAS_ORIGIN}). */
export function canvasUndoManager(doc: Y.Doc, canvasId: string): Y.UndoManager | null {
  const c = canvases(doc).get(canvasId);
  if (!(c instanceof Y.Map)) return null;
  const nodes = child(c, "nodes");
  const edges = child(c, "edges");
  if (!nodes || !edges) return null;
  // `captureTimeout: 0`: każdy zapis z kanwy (puszczenie karty, wyjście z pola) to osobny krok — szybkie „dodaj, połącz, przesuń” nie zlewa się w jeden.
  return new Y.UndoManager([nodes, edges], { trackedOrigins: new Set([CANVAS_ORIGIN]), captureTimeout: 0 });
}

/** Zmiany listy kanw: dodanie, usunięcie, nazwa — bez reagowania na każdą zmianę kart (przegląd: odczyt wszystkiego przy każdym ruchu). */
export function observeCanvasList(doc: Y.Doc, fn: () => void): () => void {
  const map = canvases(doc);
  const watched = new Map<YRecord, (e: Y.YMapEvent<unknown>) => void>();
  const sync = () => {
    for (const [c, h] of watched) if (![...map.values()].includes(c)) { c.unobserve(h); watched.delete(c); }
    map.forEach((c) => {
      if (!(c instanceof Y.Map) || watched.has(c)) return;
      const h = (e: Y.YMapEvent<unknown>) => { if (e.keysChanged.has("name")) fn(); };
      c.observe(h);
      watched.set(c, h);
    });
  };
  const onTop = () => { sync(); fn(); };
  sync();
  map.observe(onTop);
  return () => { map.unobserve(onTop); for (const [c, h] of watched) c.unobserve(h); };
}

/** Zmiany jednej kanwy (karty, strzałki, nazwa) i jej usunięcie. */
export function observeCanvas(doc: Y.Doc, id: string, fn: () => void): () => void {
  const map = canvases(doc);
  let current: YRecord | null = null;
  const h = () => fn();
  const attach = () => {
    const c = map.get(id);
    const next = c instanceof Y.Map ? c : null;
    if (next === current) return;
    current?.unobserveDeep(h);
    current = next;
    current?.observeDeep(h);
  };
  const onTop = (e: Y.YMapEvent<YRecord>) => { if (e.keysChanged.has(id)) { attach(); fn(); } };
  attach();
  map.observe(onTop);
  return () => { map.unobserve(onTop); current?.unobserveDeep(h); };
}

/** Kanwy do kopii zapasowej (sekcja „Kanwy”). */
export interface CanvasDumpEntry { id: string; name: string; createdAt: number; updatedAt: number; nodes: CanvasNode[]; edges: CanvasEdge[] }

export function canvasesDump(doc: Y.Doc): CanvasDumpEntry[] {
  return listCanvases(doc).map((m) => ({ id: m.id, name: m.name, createdAt: m.createdAt, updatedAt: m.updatedAt, ...readCanvas(doc, m.id)! }));
}

/**
 * Scalanie z kopii bez nadpisywania: nowa kanwa powstaje, w istniejącej dochodzą tylko brakujące węzły i krawędzie.
 * Każdy wpis przechodzi walidację (`cleanCanvas`). Zwraca liczbę kanw, które coś dostały.
 */
export function mergeCanvasesDump(doc: Y.Doc, raw: unknown): number {
  if (!Array.isArray(raw)) return 0;
  let changed = 0;
  for (const item of raw.slice(0, 500)) {
    const o = (item && typeof item === "object" ? item : {}) as Partial<CanvasDumpEntry>;
    if (typeof o.id !== "string" || !/^[\w-]{1,64}$/.test(o.id)) continue;
    const data = cleanCanvas({ nodes: o.nodes, edges: o.edges });
    const existing = readCanvas(doc, o.id);
    if (!existing) {
      const updated = Number(o.updatedAt) || Date.now();
      createCanvas(doc, typeof o.name === "string" ? o.name : "", data, o.id, updated, Number(o.createdAt) || updated);
      changed++;
      continue;
    }
    const haveNodes = new Set(existing.nodes.map((n) => n.id));
    const haveEdges = new Set(existing.edges.map((e) => e.id));
    const nodes = data.nodes.filter((n) => !haveNodes.has(n.id));
    const edges = data.edges.filter((e) => !haveEdges.has(e.id));
    if (nodes.length) upsertNodes(doc, o.id, nodes);
    if (edges.length) upsertEdges(doc, o.id, edges);
    if (nodes.length || edges.length) changed++;
  }
  return changed;
}
