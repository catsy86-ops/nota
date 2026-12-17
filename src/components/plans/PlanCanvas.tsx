import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import type { PlanPoint } from "@/lib/plans/model";
import { clampView, fitView, panBy, pinchView, screenToImage, zoomAt, type Viewport } from "@/lib/plans/viewport";
import { prefersReducedMotion } from "@/lib/motion";
import { PAPER } from "@/lib/paint/colors";
import { DelayedSpinner } from "@/components/DelayedSpinner";

/** Ruch krótszy niż tyle pikseli ekranu to stuknięcie, nie przesunięcie. */
const TAP_SLOP = 8;
const KEY_PAN = 48;
/** Drugie stuknięcie w tym czasie i promieniu to podwójne stuknięcie (powiększenie). */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 24;
/** Największe powiększenie przy pokazywaniu trafienia (jak `SCALE_MAX` w `viewport.ts`). */
const SHOW_SCALE_MAX = 8;
/** Bezwładność: prędkość z ostatnich ms ruchu, wygaszanie wykładnicze (stała czasu jak w przewijaniu iOS). */
const FLING_SAMPLE_MS = 100;
const FLING_TAU_MS = 325;
const FLING_MIN_SPEED = 0.25;
const FLING_STOP_SPEED = 0.02;

/** Stan obrazu pod planem: wczytywanie, brak bajtów na urządzeniu, bajty niezgodne z analizą, gotowy. */
export type PlanImageStatus = "loading" | "missing" | "bad" | "ready";

export interface PlanCanvasHandle {
  fit(): void;
  zoomBy(factor: number): void;
  /** Prostokąt `[x, y, w, h]` (piksele obrazu) na środku okna, przybliżony tak, żeby był czytelny (trafienie szukania). */
  show(box: readonly [number, number, number, number]): void;
  /** Aktualny widok (do testów i paneli, które przeliczają współrzędne). */
  view(): Viewport;
}

interface Props {
  status: PlanImageStatus;
  /** Podkład pod nakładkami (`PlanBackground`) — dostaje widok i rozmiar okna; rysowany tylko przy `status: "ready"`. */
  background?: (view: Viewport, size: { w: number; h: number }) => ReactNode;
  /** Podwójne stuknięcie przybliża 2× (w narzędziach rysowania stuknięcia to punkty, więc tam wyłączone). */
  doubleTapZoom?: boolean;
  /** Wymiary ORYGINAŁU — wszystkie współrzędne nakładek są w jego pikselach. */
  width: number;
  height: number;
  /** Nakładki w układzie obrazu; dostają skalę, żeby linie i uchwyty miały stałą grubość na ekranie. */
  children?: (scale: number) => ReactNode;
  /** Stuknięcie w plan (bez przesunięcia) — punkt w pikselach oryginału. */
  onTap?: (p: PlanPoint) => void;
  /** Ruch kursora nad planem (podgląd rysowanej trasy) — punkt w pikselach oryginału; `null` = poza planem. */
  onHover?: (p: PlanPoint | null) => void;
  /**
   * Naciśnięcie na planie: `true` = to uchwyt (np. punkt trasy) — dalszy ruch idzie do `onPressMove`
   * zamiast przesuwać plan, a puszczenie do `onPressEnd`. `scale` pozwala liczyć promień trafienia na ekranie.
   */
  onPressStart?: (p: PlanPoint, scale: number, pointerType: string) => boolean;
  onPressMove?: (p: PlanPoint) => void;
  onPressEnd?: () => void;
  /** Klawisz na płótnie przed obsługą widoku: `true` = obsłużony. `center` = środek okna w pikselach obrazu (celownik). */
  onKeyAction?: (key: string, center: PlanPoint) => boolean;
  /** Celownik w środku okna przy obsłudze z klawiatury (rysowanie, kalibracja). */
  crosshair?: boolean;
  label: string;
  cursor?: string;
}

/**
 * Płótno planu: podkład (`background`, płótno 2D) i nad nim SVG z nakładkami w układzie oryginału, oba z transformacją
 * widoku (`viewport.ts`). Jeden palec albo mysz przesuwa (z bezwładnością po puszczeniu), dwa palce przybliżają,
 * podwójne stuknięcie przybliża 2×, kółko przybliża wokół kursora, klawiatura: strzałki, `+`/`-`, `0` = dopasuj.
 * Krótkie stuknięcie bez ruchu idzie do `onTap` (rysowanie, kalibracja).
 */
export const PlanCanvas = forwardRef<PlanCanvasHandle, Props>(function PlanCanvas({ status, background, doubleTapZoom, width, height, children, onTap, onHover, onPressStart, onPressMove, onPressEnd, onKeyAction, crosshair, label, cursor }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<Viewport | null>(null);
  const viewRef = useRef<Viewport | null>(null);
  viewRef.current = view;
  const pointers = useRef(new Map<number, PlanPoint>());
  const gesture = useRef<{ start: PlanPoint; moved: boolean; pinched: boolean; handle: boolean } | null>(null);
  /** Ostatnie położenia palca przy przesuwaniu (do prędkości bezwładności). */
  const trail = useRef<{ t: number; x: number; y: number }[]>([]);
  const fling = useRef(0);
  const lastTap = useRef<{ t: number; p: PlanPoint } | null>(null);
  const stopFling = useCallback(() => { if (fling.current) cancelAnimationFrame(fling.current); fling.current = 0; }, []);
  useEffect(() => stopFling, [stopFling]);

  const local = (e: { clientX: number; clientY: number }): PlanPoint => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const clamp = (v: Viewport) => clampView(v, width, height, size.w, size.h);
  /** Bieżące granice dla klatek bezwładności (okno mogło zmienić rozmiar w trakcie). */
  const clampRef = useRef(clamp);
  clampRef.current = clamp;
  // Każda zmiana widoku spoza bezwładności (palec, kółko, klawisze, „Dopasuj”, przybliżanie) ją zatrzymuje.
  const apply = useCallback((v: Viewport) => { stopFling(); setView(clampView(v, width, height, size.w, size.h)); }, [width, height, size.w, size.h, stopFling]);
  const fit = useCallback(() => { stopFling(); if (size.w && size.h) setView(fitView(width, height, size.w, size.h)); }, [width, height, size.w, size.h, stopFling]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  // Widok początkowy: cały plan w oknie. Nowy obraz albo pierwszy pomiar okna — dopasowanie od nowa.
  useEffect(() => { if (size.w && size.h && !viewRef.current) fit(); }, [size.w, size.h, fit]);
  useEffect(() => { setView(null); }, [width, height]);

  useImperativeHandle(ref, () => ({
    fit,
    zoomBy: (factor: number) => { const v = viewRef.current; if (v) apply(zoomAt(v, factor, { x: size.w / 2, y: size.h / 2 })); },
    show: ([x, y, w, h]: readonly [number, number, number, number]) => {
      const v = viewRef.current;
      if (!v || !size.w || !size.h) return;
      // Napis zajmuje ok. 1/6 okna; nie oddalamy, gdy już jest bliżej, i nie ponad największe powiększenie.
      const s = Math.min(SHOW_SCALE_MAX, Math.max(v.scale, Math.min(size.w / Math.max(w * 6, 1), size.h / Math.max(h * 6, 1))));
      apply({ scale: s, tx: size.w / 2 - (x + w / 2) * s, ty: size.h / 2 - (y + h / 2) * s });
    },
    view: () => viewRef.current ?? { scale: 1, tx: 0, ty: 0 },
  }), [fit, apply, size.w, size.h]);

  // Kółko: natywny nasłuch bez `passive`, żeby przewijanie strony nie szło razem z przybliżaniem.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      if (!v) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      apply(zoomAt(v, Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [apply]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stopFling();
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const v = viewRef.current;
    if (pointers.current.size === 1) {
      const handle = !!(v && onPressStart?.(screenToImage(v, p), v.scale, e.pointerType));
      gesture.current = { start: p, moved: false, pinched: false, handle };
      trail.current = [{ t: e.timeStamp, ...p }];
    } else if (gesture.current) {
      // Drugi palec w trakcie przeciągania uchwytu: kończymy uchwyt, dalej szczypanie.
      if (gesture.current.handle) { gesture.current.handle = false; onPressEnd?.(); }
      gesture.current.pinched = true;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    const v = viewRef.current;
    if (v && onHover && pointers.current.size === 0) onHover(screenToImage(v, p));
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !v) return;
    if (pointers.current.size >= 2) {
      const ids = [...pointers.current.keys()].slice(0, 2);
      const before = ids.map((id) => pointers.current.get(id)!) as [PlanPoint, PlanPoint];
      pointers.current.set(e.pointerId, p);
      const after = ids.map((id) => pointers.current.get(id)!) as [PlanPoint, PlanPoint];
      apply(pinchView(v, before, after));
      return;
    }
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (g?.handle) { g.moved = true; onPressMove?.(screenToImage(v, p)); return; }
    trail.current.push({ t: e.timeStamp, ...p });
    if (trail.current.length > 8) trail.current.shift();
    if (g && !g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < TAP_SLOP) return;
    if (g && !g.moved) { g.moved = true; apply(panBy(v, p.x - g.start.x, p.y - g.start.y)); return; }
    apply(panBy(v, p.x - prev.x, p.y - prev.y));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const had = pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size === 0) {
      gesture.current = null;
      if (g?.handle) { onPressEnd?.(); if (g.moved) return; }
      const v = viewRef.current;
      if (!had || !g || g.pinched || !v || e.type !== "pointerup") return;
      if (g.moved) { startFling(e.timeStamp); return; }
      const p = local(e);
      const prev = lastTap.current;
      if (doubleTapZoom && prev && e.timeStamp - prev.t < DOUBLE_TAP_MS && Math.hypot(p.x - prev.p.x, p.y - prev.p.y) < DOUBLE_TAP_PX) {
        lastTap.current = null;
        apply(zoomAt(v, 2, p));
        return;
      }
      lastTap.current = doubleTapZoom ? { t: e.timeStamp, p } : null;
      onTap?.(screenToImage(v, p));
    }
  };

  /**
   * Po puszczeniu przesuwanego planu: dalszy ruch z prędkością palca, wygasający (bez, gdy ruch ograniczony). Palec, który
   * zatrzymał się przed puszczeniem (brak ruchu od `FLING_SAMPLE_MS / 2`), nie rzuca planem.
   */
  function startFling(now: number) {
    const pts = trail.current.filter((s) => now - s.t <= FLING_SAMPLE_MS);
    trail.current = [];
    if (pts.length < 2 || now - pts[pts.length - 1].t > FLING_SAMPLE_MS / 2 || prefersReducedMotion()) return;
    const a = pts[0], b = pts[pts.length - 1];
    const dt = Math.max(1, b.t - a.t);
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
    if (Math.hypot(vx, vy) < FLING_MIN_SPEED) return;
    let last = performance.now();
    const step = (t: number) => {
      const v = viewRef.current;
      const d = Math.min(64, t - last);
      last = t;
      if (!v || Math.hypot(vx, vy) < FLING_STOP_SPEED) { fling.current = 0; return; }
      const next = clampRef.current(panBy(v, vx * d, vy * d));
      // Oparty o krawędź planu — koniec ruchu, zamiast przerysowywać ten sam widok do wygaśnięcia.
      if (next.tx === v.tx && next.ty === v.ty) { fling.current = 0; return; }
      setView(next);
      const decay = Math.exp(-d / FLING_TAU_MS);
      vx *= decay; vy *= decay;
      fling.current = requestAnimationFrame(step);
    };
    fling.current = requestAnimationFrame(step);
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const v = viewRef.current;
    if (!v) return;
    stopFling();
    const center = { x: size.w / 2, y: size.h / 2 };
    if (onKeyAction?.(e.key, screenToImage(v, center))) { e.preventDefault(); return; }
    const step: Record<string, () => Viewport> = {
      ArrowLeft: () => panBy(v, KEY_PAN, 0), ArrowRight: () => panBy(v, -KEY_PAN, 0),
      ArrowUp: () => panBy(v, 0, KEY_PAN), ArrowDown: () => panBy(v, 0, -KEY_PAN),
      "+": () => zoomAt(v, 1.25, center), "=": () => zoomAt(v, 1.25, center), "-": () => zoomAt(v, 0.8, center),
    };
    if (e.key === "0") { e.preventDefault(); fit(); return; }
    const f = step[e.key];
    if (f) { e.preventDefault(); apply(f()); }
  };

  return (
    <div
      ref={box}
      role="application"
      aria-label={label}
      aria-roledescription="plan"
      tabIndex={0}
      data-testid="plan-canvas"
      data-scale={view ? view.scale.toFixed(4) : undefined}
      data-image-w={width}
      data-tx={view ? view.tx.toFixed(2) : undefined}
      data-ty={view ? view.ty.toFixed(2) : undefined}
      className="plan-canvas relative h-full w-full touch-none select-none overflow-hidden bg-muted outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      style={{ cursor: cursor ?? "grab" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => { if (pointers.current.size === 0) onHover?.(null); }}
      onKeyDown={onKeyDown}
    >
      {view && status === "ready" && background?.(view, size)}
      {view && (
        <svg width={size.w} height={size.h} className="absolute inset-0" aria-hidden>
          <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
            {/* Bez obrazu (wczytywanie, brak bajtów, złe bajty) nakładki dalej leżą na kartce w granicach planu. */}
            {status !== "ready" && <rect width={width} height={height} fill={PAPER} />}
            {children?.(view.scale)}
          </g>
        </svg>
      )}
      {crosshair && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 hidden size-7 -translate-x-1/2 -translate-y-1/2 [.plan-canvas:focus-visible_&]:block">
          <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-foreground/70" />
          <span className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-foreground/70" />
        </span>
      )}
      {status === "bad" && (
        <p role="alert" className="absolute inset-x-4 top-4 rounded-card bg-card/95 p-3 text-sm text-destructive-ink shadow-elevation-1">
          Obraz planu na tym urządzeniu jest uszkodzony albo niezgodny z analizą — nie został otwarty. Trasy i opisy zostają.
        </p>
      )}
      {status === "loading" && (
        // Wczytywanie bajtów obrazu: zamiast pustej kartki kółko po 300 ms (plan końcowy P1).
        <p role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 ui-hint" data-testid="plan-loading">
          <DelayedSpinner active className="size-5" />
          <span className="sr-only">Wczytuję plan…</span>
        </p>
      )}
      {status === "missing" && (
        <p className="absolute inset-x-4 top-4 rounded-card bg-card/95 p-3 text-sm text-muted-foreground shadow-elevation-1">
          Obraz planu jeszcze nie dotarł na to urządzenie. Otwórz analizę na urządzeniu, na którym ją utworzono, albo poczekaj na synchronizację.
        </p>
      )}
    </div>
  );
});
