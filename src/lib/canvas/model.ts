/**
 * Faza 8 (plan rozbudowy 2026-10-23): kanwa w formacie zgodnym z JSON Canvas 1.0 (Obsidian). Czysty model —
 * walidacja, import i eksport `.canvas`. W aplikacji węzeł notatki trzyma `noteId` (tytuł może się zmienić),
 * a w pliku staje się węzłem `file` ze ścieżką `Tytuł.md`.
 */

export type CanvasSide = "top" | "right" | "bottom" | "left";
export type CanvasEnd = "none" | "arrow";

interface NodeBase {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Kolor JSON Canvas: „1”–„6” (paleta) albo `#rrggbb`. */
  color?: string;
}

export type CanvasNode =
  | (NodeBase & { type: "text"; text: string })
  | (NodeBase & { type: "note"; noteId: string })
  | (NodeBase & { type: "link"; url: string })
  | (NodeBase & { type: "group"; label?: string });

export interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: CanvasSide;
  toSide?: CanvasSide;
  fromEnd?: CanvasEnd;
  toEnd?: CanvasEnd;
  color?: string;
  label?: string;
}

export interface CanvasData { nodes: CanvasNode[]; edges: CanvasEdge[] }

export const CANVAS_LIMITS = { nodes: 2000, edges: 4000, text: 20_000, label: 200, url: 2048, coord: 1_000_000, size: 20_000 } as const;
const SIDES: readonly CanvasSide[] = ["top", "right", "bottom", "left"];
const ENDS: readonly CanvasEnd[] = ["none", "arrow"];

const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const idOk = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);

export function cleanColor(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  return /^[1-6]$/.test(v) || /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined;
}

/** Adres linku: tylko http(s) — `javascript:` i podobne nie przejdą do karty z linkiem. */
export function cleanUrl(v: unknown): string | null {
  const s = str(v, CANVAS_LIMITS.url).trim();
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Jeden węzeł po walidacji; zły kształt = `null`. */
export function cleanNode(raw: unknown): CanvasNode | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!idOk(r.id)) return null;
  const { coord, size } = CANVAS_LIMITS;
  const base: NodeBase = {
    id: r.id,
    x: num(r.x, -coord, coord, 0),
    y: num(r.y, -coord, coord, 0),
    width: num(r.width, 40, size, 260),
    height: num(r.height, 40, size, 140),
    ...(cleanColor(r.color) ? { color: cleanColor(r.color) } : {}),
  };
  switch (r.type) {
    case "text": return { ...base, type: "text", text: str(r.text, CANVAS_LIMITS.text) };
    case "note": return idOk(r.noteId) ? { ...base, type: "note", noteId: r.noteId } : null;
    case "link": { const url = cleanUrl(r.url); return url ? { ...base, type: "link", url } : null; }
    case "group": { const label = str(r.label, CANVAS_LIMITS.label); return { ...base, type: "group", ...(label ? { label } : {}) }; }
    default: return null;
  }
}

/** Krawędź po walidacji; musi łączyć dwa istniejące węzły. */
export function cleanEdge(raw: unknown, nodeIds: ReadonlySet<string>): CanvasEdge | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!idOk(r.id) || typeof r.fromNode !== "string" || typeof r.toNode !== "string") return null;
  if (!nodeIds.has(r.fromNode) || !nodeIds.has(r.toNode) || r.fromNode === r.toNode) return null;
  const side = (v: unknown) => (SIDES.includes(v as CanvasSide) ? (v as CanvasSide) : undefined);
  const end = (v: unknown) => (ENDS.includes(v as CanvasEnd) ? (v as CanvasEnd) : undefined);
  const label = str(r.label, CANVAS_LIMITS.label);
  const e: CanvasEdge = { id: r.id, fromNode: r.fromNode, toNode: r.toNode };
  if (side(r.fromSide)) e.fromSide = side(r.fromSide);
  if (side(r.toSide)) e.toSide = side(r.toSide);
  if (end(r.fromEnd)) e.fromEnd = end(r.fromEnd);
  if (end(r.toEnd)) e.toEnd = end(r.toEnd);
  if (cleanColor(r.color)) e.color = cleanColor(r.color);
  if (label) e.label = label;
  return e;
}

/** Cała kanwa: węzły (powtórzone id odpadają), potem krawędzie między nimi; limity liczby. */
export function cleanCanvas(raw: unknown): CanvasData {
  const r = (raw && typeof raw === "object" ? raw : {}) as { nodes?: unknown; edges?: unknown };
  const nodes: CanvasNode[] = [];
  const seen = new Set<string>();
  for (const n of Array.isArray(r.nodes) ? r.nodes.slice(0, CANVAS_LIMITS.nodes) : []) {
    const c = cleanNode(n);
    if (c && !seen.has(c.id)) { seen.add(c.id); nodes.push(c); }
  }
  const edges: CanvasEdge[] = [];
  const seenEdges = new Set<string>();
  for (const e of Array.isArray(r.edges) ? r.edges.slice(0, CANVAS_LIMITS.edges) : []) {
    const c = cleanEdge(e, seen);
    if (c && !seenEdges.has(c.id)) { seenEdges.add(c.id); edges.push(c); }
  }
  return { nodes, edges };
}

/** Notatka widziana przez eksport/import: id i tytuł (do ścieżki pliku). */
interface NoteRef { id: string; title: string }

const fileOf = (title: string) => `${title.trim() || "Bez tytułu"}.md`;

/** Eksport `.canvas` (JSON Canvas 1.0). Węzeł notatki → `file` ze ścieżką `Tytuł.md`; brakująca notatka → tekst. */
export function toJsonCanvas(data: CanvasData, notes: readonly NoteRef[]): string {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const nodes = data.nodes.map((n) => {
    const { type: _t, ...rest } = n as CanvasNode & Record<string, unknown>;
    if (n.type === "note") {
      const { noteId: _id, ...geo } = rest as NodeBase & { noteId: string };
      const note = byId.get(n.noteId);
      return note ? { ...geo, type: "file", file: fileOf(note.title) } : { ...geo, type: "text", text: "(notatka usunięta)" };
    }
    return { ...rest, type: n.type };
  });
  return JSON.stringify({ nodes, edges: data.edges }, null, "\t");
}

/**
 * Import `.canvas`: węzeł `file` z notatką o tym tytule (bez `.md`, bez wielkości liter) staje się węzłem notatki;
 * inny plik — tekstem z nazwą pliku (obrazy i PDF-y nie są przenoszone). Nowe id, żeby dwa importy się nie zderzyły.
 */
export function fromJsonCanvas(json: string, notes: readonly NoteRef[], newId: () => string): CanvasData {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { nodes: [], edges: [] }; }
  const byTitle = new Map(notes.map((n) => [n.title.trim().toLowerCase(), n.id]));
  const r = (raw && typeof raw === "object" ? raw : {}) as { nodes?: unknown[]; edges?: unknown[] };
  const idMap = new Map<string, string>();
  const nodes = (Array.isArray(r.nodes) ? r.nodes : []).map((n) => {
    const o = (n && typeof n === "object" ? n : {}) as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id : "";
    const fresh = newId();
    if (id) idMap.set(id, fresh);
    if (o.type === "file") {
      const file = str(o.file, 512);
      const title = (file.split("/").pop() ?? file).replace(/\.md$/i, "").trim().toLowerCase();
      const noteId = /\.md$/i.test(file) ? byTitle.get(title) : undefined;
      return noteId ? { ...o, id: fresh, type: "note", noteId } : { ...o, id: fresh, type: "text", text: file };
    }
    return { ...o, id: fresh };
  });
  const edges = (Array.isArray(r.edges) ? r.edges : []).map((e) => {
    const o = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    return { ...o, id: newId(), fromNode: idMap.get(o.fromNode as string), toNode: idMap.get(o.toNode as string) };
  });
  return cleanCanvas({ nodes, edges });
}
