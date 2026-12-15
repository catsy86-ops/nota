import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ExternalLink, FileText, Group, Link2, Maximize, Minus, Plus, Redo2, Spline, StickyNote, Trash2, Type, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { yjsStore } from "@/lib/yjsStore";
import { useCanvasData } from "@/lib/canvas/useCanvas";
import { canvasUndoManager, patchNodes, removeEdges, removeNodes, upsertEdges, upsertNodes } from "@/lib/canvas/yCanvas";
import type { CanvasData, CanvasEdge, CanvasNode } from "@/lib/canvas/model";
import type { Note } from "@/lib/types/note";
import { CanvasMinimap } from "./CanvasMinimap";
import { CANVAS_COLOR_LABEL, edgePath, fitView, GRID, noteColorOf, snap, zoomAt, type View } from "./canvasGeometry";
import { CanvasAddDialog, type AddKind } from "./CanvasAddDialog";

type NoteRef = Pick<Note, "id" | "title" | "content" | "locked">;

type Gesture =
  | { kind: "pan"; startX: number; startY: number; view: View }
  | { kind: "move"; id: string; startX: number; startY: number; node: CanvasNode; moved: boolean; others: CanvasNode[] }
  | { kind: "box"; x0: number; y0: number }
  | { kind: "resize"; id: string; startX: number; startY: number; node: CanvasNode }
  | { kind: "pinch"; dist: number; cx: number; cy: number; view: View };

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

/**
 * Faza 8: kanwa jak kartka zeszytu — kratka 20 px przesuwa się i skaluje razem z widokiem, karty przyciągają się do
 * niej. Przesuwanie tła jednym palcem lub myszą, powiększanie dwoma palcami albo Ctrl + kółko. Zmiany położenia
 * zapisują się dopiero po puszczeniu (jeden krok Cofnij), tekst — po wyjściu z pola.
 */
export function CanvasBoard({ canvasId, notes, onOpenNote }: { canvasId: string; notes: readonly NoteRef[]; onOpenNote: (id: string) => void }) {
  const data = useCanvasData(canvasId);
  const boardRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, scale: 1 });
  const [selected, setSelected] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | "pick" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraftState] = useState<CanvasNode | null>(null); // przesuwana albo zmieniana karta przed zapisem
  // Ten sam szkic w refie: `pointerup` może przyjść, zanim ostatni ruch się wyrenderuje (przegląd — karta wracała).
  const draftRef = useRef<CanvasNode | null>(null);
  const setDraft = (d: CanvasNode | null) => { draftRef.current = d; setDraftState(d); };
  // Podwójne stuknięcie liczone samodzielnie — `detail` w zdarzeniach wskaźnika jest zawsze 0.
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  // K1 planu rozwoju: dodatkowe zaznaczone karty (Shift+klik, ramka) i ich wspólne przesunięcie przed zapisem.
  const [extra, setExtra] = useState<ReadonlySet<string>>(() => new Set());
  const [shift, setShiftState] = useState<{ ids: ReadonlySet<string>; dx: number; dy: number } | null>(null);
  const shiftRef = useRef<typeof shift>(null);
  const setShift = (v: typeof shift) => { shiftRef.current = v; setShiftState(v); };
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [adding, setAdding] = useState<AddKind | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [, setTick] = useState(0);

  const undo = useMemo(() => canvasUndoManager(yjsStore.doc, canvasId), [canvasId]);
  useEffect(() => {
    if (!undo) return;
    const bump = () => setTick((t) => t + 1);
    undo.on("stack-item-added", bump);
    undo.on("stack-item-popped", bump);
    return () => { undo.off("stack-item-added", bump); undo.off("stack-item-popped", bump); undo.destroy(); };
  }, [undo]);

  // Tablica jest w DOM dopiero, gdy kanwa się wczytała — od tego zależy podpięcie nasłuchu kółka.
  const hasData = data !== null;
  // Kółko: własny nasłuch bez `passive`, żeby Ctrl + kółko nie powiększało całej strony, a przewijanie nie przewijało jej pod kanwą.
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, Math.exp(-e.deltaY / 300), sx, sy));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hasData]);

  // Pierwsze otwarcie kanwy: widok obejmuje wszystkie karty.
  const fitted = useRef<string | null>(null);
  useEffect(() => {
    const el = boardRef.current;
    if (!el || !data || fitted.current === canvasId) return;
    fitted.current = canvasId;
    setView(fitView(data.nodes, el.clientWidth, el.clientHeight));
  }, [canvasId, data]);

  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const nodes = useMemo(() => (data?.nodes ?? []).map((n) => (draft && n.id === draft.id ? draft : shift?.ids.has(n.id) ? { ...n, x: n.x + shift.dx, y: n.y + shift.dy } : n)), [data, draft, shift]);
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  if (!data) return <p className="ui-hint p-4">Tej kanwy już nie ma — mogła zostać usunięta na innym urządzeniu.</p>;

  const local = (clientX: number, clientY: number) => {
    const r = boardRef.current!.getBoundingClientRect();
    return { sx: clientX - r.left, sy: clientY - r.top };
  };
  const toWorld = (sx: number, sy: number) => ({ x: (sx - view.x) / view.scale, y: (sy - view.y) / view.scale });
  const viewportCenter = () => {
    const el = boardRef.current!;
    return toWorld(el.clientWidth / 2, el.clientHeight / 2);
  };

  function onPointerDown(e: RPointerEvent<HTMLDivElement>) {
    // Trafienie po położeniu, nie po `target`: przy szybkim drugim stuknięciu przeglądarka kieruje je jeszcze do tablicy
    // (przechwycenie wskaźnika z pierwszego), więc karta by go nie dostała.
    const hit = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null) ?? (e.target as HTMLElement);
    if (hit.closest("button, a, textarea, input")) return;
    boardRef.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const nodeEl = hit.closest<HTMLElement>("[data-node-id]");
    const resizeEl = hit.closest<HTMLElement>("[data-resize]");
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const c = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      gesture.current = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), cx: c.sx, cy: c.sy, view };
      setDraft(null);
      return;
    }
    if (nodeEl) {
      const id = nodeEl.dataset.nodeId!;
      const node = nodeById.get(id)!;
      if (connectFrom) {
        if (connectFrom === "pick") setConnectFrom(id);
        else if (connectFrom !== id) {
          upsertEdges(yjsStore.doc, canvasId, [{ id: newId(), fromNode: connectFrom, toNode: id, toEnd: "arrow" }]);
          setConnectFrom(null);
        }
        return;
      }
      // Shift+klik: karta dochodzi do zaznaczenia albo z niego wypada (bez przesuwania).
      if (e.shiftKey && !resizeEl) {
        const primary = selected?.kind === "node" ? selected.id : null;
        if (!primary) { setSelected({ kind: "node", id }); setExtra(new Set()); }
        else if (primary === id) {
          const [next, ...rest] = [...extra];
          setSelected(next ? { kind: "node", id: next } : null);
          setExtra(new Set(rest));
        } else {
          const nextExtra = new Set(extra);
          if (nextExtra.has(id)) nextExtra.delete(id); else nextExtra.add(id);
          setExtra(nextExtra);
        }
        return;
      }
      const inSelection = (selected?.kind === "node" && selected.id === id) || extra.has(id);
      const keep = inSelection ? [selected?.kind === "node" ? selected.id : null, ...extra].filter((x): x is string => !!x && x !== id) : [];
      if (!inSelection) setExtra(new Set());
      else setExtra(new Set(keep));
      setSelected({ kind: "node", id });
      // Przesuwana grupa zabiera karty leżące w całości w jej ramce.
      const inside = node.type === "group"
        ? nodes.filter((o) => o.id !== id && o.x >= node.x && o.y >= node.y && o.x + o.width <= node.x + node.width && o.y + o.height <= node.y + node.height).map((o) => o.id)
        : [];
      const others = [...new Set([...keep, ...inside])].map((x) => nodeById.get(x)).filter((x): x is CanvasNode => !!x);
      gesture.current = resizeEl
        ? { kind: "resize", id, startX: e.clientX, startY: e.clientY, node }
        : { kind: "move", id, startX: e.clientX, startY: e.clientY, node, moved: false, others };
      return;
    }
    if (e.shiftKey && !connectFrom) {
      // Shift + przeciągnięcie po tle: ramka zaznaczenia.
      const r = local(e.clientX, e.clientY);
      const w = toWorld(r.sx, r.sy);
      gesture.current = { kind: "box", x0: w.x, y0: w.y };
      setBox({ x0: w.x, y0: w.y, x1: w.x, y1: w.y });
      return;
    }
    if (!hit.closest("[data-edge-id]")) { setSelected(null); setExtra(new Set()); }
    gesture.current = { kind: "pan", startX: e.clientX, startY: e.clientY, view };
  }

  function onPointerMove(e: RPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const c = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      const zoomed = zoomAt(g.view, dist / g.dist, g.cx, g.cy);
      setView({ ...zoomed, x: zoomed.x + (c.sx - g.cx), y: zoomed.y + (c.sy - g.cy) });
    } else if (g.kind === "pan") {
      setView({ ...g.view, x: g.view.x + e.clientX - g.startX, y: g.view.y + e.clientY - g.startY });
    } else if (g.kind === "move") {
      const dx = (e.clientX - g.startX) / view.scale, dy = (e.clientY - g.startY) / view.scale;
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      const x = snap(g.node.x + dx), y = snap(g.node.y + dy);
      setDraft({ ...g.node, x, y });
      if (g.others.length) setShift({ ids: new Set(g.others.map((o) => o.id)), dx: x - g.node.x, dy: y - g.node.y });
    } else if (g.kind === "box") {
      const r = local(e.clientX, e.clientY);
      const w = toWorld(r.sx, r.sy);
      setBox({ x0: g.x0, y0: g.y0, x1: w.x, y1: w.y });
    } else if (g.kind === "resize") {
      const dx = (e.clientX - g.startX) / view.scale, dy = (e.clientY - g.startY) / view.scale;
      setDraft({ ...g.node, width: Math.max(GRID * 4, snap(g.node.width + dx)), height: Math.max(GRID * 2, snap(g.node.height + dy)) });
    }
  }

  function onPointerUp(e: RPointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0 && g?.kind === "pinch") return;
    gesture.current = null;
    const d = draftRef.current;
    if (g?.kind === "box") {
      // Koniec ramki z pozycji wskaźnika, nie ze stanu — ostatni ruch mógł się jeszcze nie wyrenderować (jak szkic karty).
      const r = local(e.clientX, e.clientY);
      const end = toWorld(r.sx, r.sy);
      setBox(null);
      const [x0, x1] = [Math.min(g.x0, end.x), Math.max(g.x0, end.x)], [y0, y1] = [Math.min(g.y0, end.y), Math.max(g.y0, end.y)];
      const [first, ...rest] = nodes.filter((n) => n.x >= x0 && n.y >= y0 && n.x + n.width <= x1 && n.y + n.height <= y1).map((n) => n.id);
      setSelected(first ? { kind: "node", id: first } : null);
      setExtra(new Set(rest));
      return;
    }
    if (d && (g?.kind === "move" || g?.kind === "resize")) {
      // Jeden zapis (jeden krok Cofnij) dla przesuniętej karty i wszystkich, które jechały z nią.
      const moved = g.kind === "move" ? g.others : [];
      const sh = shiftRef.current;
      patchNodes(yjsStore.doc, canvasId, [
        { id: d.id, fields: { x: d.x, y: d.y, width: d.width, height: d.height } },
        ...(sh ? moved.map((o) => ({ id: o.id, fields: { x: o.x + sh.dx, y: o.y + sh.dy } })) : []),
      ]);
      setShift(null);
      lastTap.current = null;
    } else if (g?.kind === "move" && !g.moved) {
      const now = e.timeStamp;
      if (lastTap.current?.id === g.id && now - lastTap.current.at < 400) { lastTap.current = null; openNode(g.node); }
      else lastTap.current = { id: g.id, at: now };
    }
    setDraft(null);
  }

  function openNode(n: CanvasNode) {
    if (n.type === "note") onOpenNote(n.noteId);
    else if (n.type === "text" || n.type === "group") setEditing(n.id);
  }

  function add(node: Omit<CanvasNode, "id" | "x" | "y"> & Partial<Pick<CanvasNode, "x" | "y">>) {
    const c = viewportCenter();
    const spot = freeSpot(nodes, snap(c.x - node.width / 2), snap(c.y - node.height / 2), node.width, node.height, node.type === "group");
    const n = { ...node, id: newId(), ...spot } as CanvasNode;
    upsertNodes(yjsStore.doc, canvasId, [n]);
    setSelected({ kind: "node", id: n.id });
    if (n.type === "text" || n.type === "group") setEditing(n.id);
  }

  /** Zaznaczone karty: główna i dodatkowe (K1). */
  const selectedNodeIds = (): string[] => (selected?.kind === "node" ? [selected.id, ...extra].filter((x) => nodeById.has(x)) : []);

  function removeSelected() {
    if (!selected) return;
    if (selected.kind === "node") removeNodes(yjsStore.doc, canvasId, selectedNodeIds());
    else removeEdges(yjsStore.doc, canvasId, [selected.id]);
    setSelected(null);
    setExtra(new Set());
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("textarea, input")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) undo?.redo(); else undo?.undo(); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); undo?.redo(); return; }
    if (e.key === "Escape") { setSelected(null); setExtra(new Set()); setConnectFrom(null); return; }
    if (!selected) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeSelected(); return; }
    const n = selected.kind === "node" ? nodeById.get(selected.id) : undefined;
    if (!n) return;
    if (e.key === "Enter") { e.preventDefault(); openNode(n); return; }
    const step = e.shiftKey ? GRID * 5 : GRID;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d) {
      e.preventDefault();
      const all = selectedNodeIds().map((id) => nodeById.get(id)!).filter(Boolean);
      patchNodes(yjsStore.doc, canvasId, all.map((m) => ({ id: m.id, fields: { x: m.x + d[0], y: m.y + d[1] } })));
    }
  }

  const sel = selected?.kind === "node" ? nodeById.get(selected.id) : undefined;
  const selectedColor = selected?.kind === "node" ? sel?.color : data.edges.find((x) => x.id === selected?.id)?.color;
  const setColor = (color: string | undefined) => {
    if (!selected) return;
    if (selected.kind === "node") patchNodes(yjsStore.doc, canvasId, selectedNodeIds().map((id) => ({ id, fields: { color } })));
    else {
      const edge = data.edges.find((x) => x.id === selected.id);
      if (edge) upsertEdges(yjsStore.doc, canvasId, [{ ...edge, color }]);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-2">
      <div role="toolbar" aria-label="Narzędzia kanwy" className="flex items-center gap-1 overflow-x-auto pb-1 sm:flex-wrap max-sm:-mx-4 max-sm:px-4 [&>*]:shrink-0">
        <Button size="sm" variant="outline" onClick={() => add({ type: "text", text: "", width: GRID * 13, height: GRID * 6 } as CanvasNode)}><Type aria-hidden />Tekst</Button>
        <Button size="sm" variant="outline" onClick={() => setAdding("note")}><StickyNote aria-hidden />Notatka</Button>
        <Button size="sm" variant="outline" onClick={() => setAdding("link")}><Link2 aria-hidden />Link</Button>
        <Button size="sm" variant="outline" onClick={() => add({ type: "group", label: "", width: GRID * 24, height: GRID * 14 } as CanvasNode)}><Group aria-hidden />Grupa</Button>
        <Button size="sm" variant={connectFrom ? "default" : "outline"} aria-pressed={!!connectFrom} onClick={() => setConnectFrom(connectFrom ? null : "pick")}><Spline aria-hidden />Połącz</Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <IconButton aria-label="Cofnij zmianę na kanwie" disabled={!undo?.canUndo()} onClick={() => undo?.undo()}><Undo2 /></IconButton>
        <IconButton aria-label="Ponów zmianę na kanwie" disabled={!undo?.canRedo()} onClick={() => undo?.redo()}><Redo2 /></IconButton>
        <IconButton aria-label="Pomniejsz" onClick={() => { const el = boardRef.current!; setView((v) => zoomAt(v, 1 / 1.25, el.clientWidth / 2, el.clientHeight / 2)); }}><Minus /></IconButton>
        <span className="ui-meta w-11 text-center tabular-nums" aria-live="polite">{Math.round(view.scale * 100)}%</span>
        <IconButton aria-label="Powiększ" onClick={() => { const el = boardRef.current!; setView((v) => zoomAt(v, 1.25, el.clientWidth / 2, el.clientHeight / 2)); }}><Plus /></IconButton>
        <IconButton aria-label="Pokaż wszystkie karty" onClick={() => { const el = boardRef.current!; setView(fitView(data.nodes, el.clientWidth, el.clientHeight)); }}><Maximize /></IconButton>
        {/* Kolor i usuwanie stoją zawsze (wyłączone bez zaznaczenia): pojawiający się rząd przesuwał tablicę w dół pod palcem (przegląd). */}
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <div role="group" aria-label="Kolor zaznaczonej karty albo strzałki" className="flex items-center gap-0.5">
          <button type="button" disabled={!selected} aria-label="Bez koloru" aria-pressed={!!selected && !selectedColor} onClick={() => setColor(undefined)} className="relative size-7 coarse:size-11 rounded-full border-2 border-muted-foreground/50 bg-card after:absolute after:inset-1/2 after:h-px after:w-[70%] after:-translate-1/2 after:-rotate-45 after:bg-muted-foreground aria-pressed:ring-2 aria-pressed:ring-ring disabled:opacity-40" />
          {Object.keys(CANVAS_COLOR_LABEL).map((c) => (
            <button key={c} type="button" disabled={!selected} data-swatch={noteColorOf(c)} aria-label={`Kolor ${CANVAS_COLOR_LABEL[c]}`} aria-pressed={!!selected && selectedColor === c} onClick={() => setColor(c)}
              className="size-7 coarse:size-11 rounded-full border border-border bg-(--note-ink) aria-pressed:ring-2 aria-pressed:ring-ring disabled:opacity-40" />
          ))}
        </div>
        <IconButton disabled={!selected} aria-label={selected?.kind === "edge" ? "Usuń połączenie" : "Usuń kartę"} onClick={removeSelected}><Trash2 /></IconButton>
        {/* K4 planu rozwoju: opis zaznaczonej strzałki (pole `label` JSON Canvas, do 200 znaków); zapis po wyjściu z pola. */}
        {selected?.kind === "edge" && (() => {
          const edge = data.edges.find((x) => x.id === selected.id);
          if (!edge) return null;
          const save = (raw: string) => {
            const label = raw.trim().slice(0, 200);
            if (label === (edge.label ?? "")) return;
            const next: CanvasEdge = { ...edge, label };
            if (!label) delete next.label;
            upsertEdges(yjsStore.doc, canvasId, [next]);
          };
          return (
            <input key={`${edge.id}:${edge.label ?? ""}`} defaultValue={edge.label ?? ""} placeholder="Opis strzałki" aria-label="Opis strzałki" maxLength={200}
              onBlur={(e) => save(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              className="h-9 w-40 rounded-field border border-border bg-background px-2 text-sm outline-hidden focus:ring-2 focus:ring-ring coarse:h-11" />
          );
        })()}
      </div>

      <div
        ref={boardRef}
        tabIndex={0}
        role="application"
        aria-label="Kanwa. Strzałki przesuwają zaznaczone karty, Enter otwiera, Delete usuwa. Shift+klik dodaje kartę do zaznaczenia, Shift+przeciągnięcie po tle zaznacza ramką."
        data-testid="canvas-board"
        className="relative min-h-120 flex-1 touch-none select-none overflow-hidden rounded-card border border-border bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{
          backgroundImage: "linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px)",
          backgroundSize: `${GRID * view.scale}px ${GRID * view.scale}px`,
          backgroundPosition: `${view.x - 1}px ${view.y - 1}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
            <defs>
              <marker id={`arrow-${canvasId}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
              </marker>
            </defs>
            {data.edges.map((e) => {
              const from = nodeById.get(e.fromNode), to = nodeById.get(e.toNode);
              if (!from || !to) return null;
              const { d, mid } = edgePath(e, from, to);
              const isSel = selected?.kind === "edge" && selected.id === e.id;
              return (
                <g key={e.id} data-swatch={noteColorOf(e.color)} style={{ color: "var(--note-ink, var(--muted-foreground))" }}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} className="pointer-events-auto cursor-pointer" data-edge-id={e.id}
                    onPointerDown={(ev) => { ev.stopPropagation(); setSelected({ kind: "edge", id: e.id }); }} />
                  <path d={d} fill="none" stroke="currentColor" strokeWidth={isSel ? 3 : 2} strokeLinecap="round"
                    markerEnd={(e.toEnd ?? "arrow") === "arrow" ? `url(#arrow-${canvasId})` : undefined}
                    markerStart={e.fromEnd === "arrow" ? `url(#arrow-${canvasId})` : undefined} />
                  {e.label && <text x={mid.x} y={mid.y - 6} textAnchor="middle" className="fill-foreground font-mono text-2xs">{e.label}</text>}
                </g>
              );
            })}
          </svg>

          {box && (
            <div aria-hidden data-testid="canvas-box" className="pointer-events-none absolute rounded-control border-2 border-dashed border-primary bg-primary/5"
              style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />
          )}
          {nodes.map((n) => {
            const isSel = (selected?.kind === "node" && selected.id === n.id) || extra.has(n.id);
            const note = n.type === "note" ? noteById.get(n.noteId) : undefined;
            const label = n.type === "note" ? `Notatka ${note?.locked ? "prywatna" : note?.title || "bez tytułu"}` : n.type === "text" ? `Tekst ${n.text.slice(0, 40)}` : n.type === "link" ? `Link ${n.url}` : `Grupa ${n.label ?? ""}`;
            return (
              <div
                key={n.id}
                data-node-id={n.id}
                data-note-color={noteColorOf(n.color)}
                aria-label={label}
                role="group"
                className={cn(
                  "absolute flex flex-col overflow-hidden rounded-field text-sm",
                  n.type === "group" ? "border-2 border-dashed" : "border border-border bg-card shadow-elevation-1",
                  connectFrom ? "cursor-crosshair" : "cursor-grab",
                  isSel && "ring-2 ring-ring",
                  connectFrom === n.id && "ring-2 ring-primary",
                )}
                style={{
                  left: n.x, top: n.y, width: n.width, height: n.height,
                  // Grupa: ramka i lekkie tło w kolorze z palety notatek; bez koloru — wyraźna szara ramka (tailwindowy zapas zmiennej nie działał).
                  ...(n.type === "group" ? { borderColor: "var(--note-ink, var(--muted-foreground))", backgroundColor: "color-mix(in oklch, var(--note-ink, var(--muted-foreground)) 6%, transparent)" } : {}),
                }}
              >
                {n.type === "group" && (
                  editing === n.id
                    ? <input autoFocus defaultValue={n.label ?? ""} aria-label="Nazwa grupy" className="m-1 w-1/2 rounded-field border border-border bg-background px-2 py-1 font-mono text-xs"
                        onBlur={(ev) => { patchNodes(yjsStore.doc, canvasId, [{ id: n.id, fields: { label: ev.currentTarget.value.trim() || undefined } }]); setEditing(null); }}
                        onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === "Escape") ev.currentTarget.blur(); }} />
                    : <span className="px-2 py-1 font-mono text-xs" style={{ color: "var(--note-ink, var(--muted-foreground))" }}>{n.label || "grupa"}</span>
                )}
                {n.type === "text" && (
                  editing === n.id
                    ? <textarea autoFocus defaultValue={n.text} aria-label="Tekst karty" className="h-full w-full resize-none bg-transparent p-2 outline-none"
                        onBlur={(ev) => { patchNodes(yjsStore.doc, canvasId, [{ id: n.id, fields: { text: ev.currentTarget.value } }]); setEditing(null); }}
                        onKeyDown={(ev) => { if (ev.key === "Escape") ev.currentTarget.blur(); }} />
                    : <p className={cn("whitespace-pre-wrap p-2", !n.text && "text-muted-foreground")}>{n.text || "Stuknij dwa razy, żeby pisać"}</p>
                )}
                {n.type === "note" && (
                  <div className="flex h-full flex-col gap-1 p-2">
                    <div className="flex items-start gap-1">
                      <FileText className="mt-0.5 size-4 shrink-0" style={{ color: "var(--note-ink, var(--muted-foreground))" }} aria-hidden />
                      <span className="line-clamp-2 flex-1 font-display font-semibold">{note ? (note.locked ? "Notatka prywatna" : note.title || "Bez tytułu") : "Notatka usunięta"}</span>
                      {note && <button type="button" aria-label="Otwórz notatkę" onClick={() => onOpenNote(n.noteId)} className="rounded-field p-0.5 text-muted-foreground hover:text-foreground coarse:p-2"><ExternalLink className="size-3.5" /></button>}
                    </div>
                    {note && !note.locked && <p className="line-clamp-6 whitespace-pre-wrap ui-meta">{note.content}</p>}
                  </div>
                )}
                {n.type === "link" && (
                  // Karta jak inne (da się ją przesunąć, zaznaczyć, połączyć); sam link to mały przycisk w rogu.
                  <div className="flex h-full flex-col justify-center gap-1 p-2">
                    <div className="flex items-center gap-1">
                      <Link2 className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1 truncate font-semibold">{safeHost(n.url)}</span>
                      <a href={n.url} target="_blank" rel="noopener noreferrer" aria-label={`Otwórz stronę ${safeHost(n.url)}`} className="rounded-field p-0.5 text-muted-foreground hover:text-foreground coarse:p-2"><ExternalLink className="size-3.5" /></a>
                    </div>
                    <span className="truncate text-xs text-muted-foreground">{n.url}</span>
                  </div>
                )}
                {isSel && <span data-resize aria-hidden className="absolute bottom-0 right-0 size-4 cursor-nwse-resize rounded-tl-field bg-ring/60 coarse:size-6" />}
              </div>
            );
          })}
        </div>
        {connectFrom && (
          <p role="status" className="pointer-events-none absolute inset-x-0 top-2 mx-auto w-fit max-w-[90%] rounded-field bg-popover px-3 py-1.5 text-center text-xs shadow-elevation-2">
            {connectFrom === "pick" ? "Stuknij kartę, z której wychodzi strzałka." : "Teraz stuknij kartę, do której prowadzi. Esc — anuluj."}
          </p>
        )}
        <CanvasMinimap nodes={nodes} view={view} boardW={boardRef.current?.clientWidth ?? 0} boardH={boardRef.current?.clientHeight ?? 0}
          onCenter={(wx, wy) => { const el = boardRef.current!; setView((v) => ({ ...v, x: el.clientWidth / 2 - wx * v.scale, y: el.clientHeight / 2 - wy * v.scale })); }} />
        {data.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
            <p className="ui-hint max-w-xs">Pusta kartka. Dodaj notatkę albo tekst z paska wyżej, potem połącz karty strzałką.</p>
          </div>
        )}
      </div>

      <CanvasAddDialog
        kind={adding}
        notes={notes}
        onClose={() => setAdding(null)}
        onAddNote={(noteId) => add({ type: "note", noteId, width: GRID * 14, height: GRID * 9 } as CanvasNode)}
        onAddLink={(url) => add({ type: "link", url, width: GRID * 14, height: GRID * 4 } as CanvasNode)}
      />
    </div>
  );
}

/**
 * Miejsce na nową kartę: środek widoku, a gdy zajęty — najbliższe wolne pole kratki obok (w prawo, w dół, w lewo,
 * w górę, coraz dalej). Bez tego każda nowa karta przykrywała poprzednią. Grupa może leżeć pod kartami.
 */
function freeSpot(nodes: readonly CanvasNode[], x: number, y: number, w: number, h: number, isGroup: boolean): { x: number; y: number } {
  const blockers = isGroup ? nodes.filter((n) => n.type === "group") : nodes.filter((n) => n.type !== "group");
  const free = (px: number, py: number) => blockers.every((n) => px + w + GRID <= n.x || px >= n.x + n.width + GRID || py + h + GRID <= n.y || py >= n.y + n.height + GRID);
  if (free(x, y)) return { x, y };
  const stepX = snap(w + GRID * 2), stepY = snap(h + GRID * 2);
  for (let ring = 1; ring <= 6; ring++) {
    for (const [dx, dy] of [[ring, 0], [0, ring], [-ring, 0], [0, -ring], [ring, ring], [-ring, ring], [ring, -ring], [-ring, -ring]]) {
      const px = x + dx * stepX, py = y + dy * stepY;
      if (free(px, py)) return { x: px, y: py };
    }
  }
  return { x: x + GRID * 2, y: y + GRID * 2 };
}

function safeHost(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

export type { CanvasData };
