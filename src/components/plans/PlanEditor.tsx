import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CircleDot, ClipboardList, Minus, MousePointer2, Pencil, Plus, Redo2, RotateCw, Ruler, ScanSearch, Spline, Undo2, X } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { toast } from "sonner";
import { usePlanImageUrl } from "./usePlanImageUrl";
import { checkStoredPlanImage } from "@/lib/plans/imageSniff";
import { metersPerPixel, pickRoute, pickVertex } from "@/lib/plans/geometry";
import { PLAN_NAME_MAX, PLAN_ROUTE_POINTS_MAX, type PipeRoute, type PlanPoint, type SystemType } from "@/lib/plans/model";
import {
  clearPlansUndo, newPlanId, redoPlans, removePlanEntity, renamePlan, savePlanEntity, setPlanCalibration, setPlanColors, stopPlansCapture, undoPlans, usePlansUndo,
} from "@/lib/plans/plansStore";
import { snapAngle } from "@/lib/plans/systems";
import type { PlanData } from "@/lib/plans/yPlans";
import { toastWithUndo } from "@/lib/undoToast";
import { modShortcut } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { PlanCanvas, type PlanCanvasHandle } from "./PlanCanvas";
import { PlanOverlay } from "./PlanOverlay";
import { OcrSection, type OcrProposal, type OcrRun } from "./OcrPanel";
import { DetectSection, type DetectRun, type RouteProposal } from "./DetectPanel";
import { FittingsSection, SymbolPlaceSection, SymbolSection } from "./SymbolPanel";
import { MaterialsPanel } from "./MaterialsPanel";
import { pickSymbol, proposeFittings, type FittingProposal } from "@/lib/plans/fittings";
import type { DetectedSymbol, SymbolType } from "@/lib/plans/model";
import { imageStore } from "@/lib/imageStore";
import { interpretOcrText, OCR_SURE } from "@/lib/plans/diameters";
import { overlapRatio } from "@/lib/plans/tiles";
import { suggestDiameters } from "@/lib/plans/assign";
import type { DetectedText } from "@/lib/plans/model";
import { DraftSection, RouteSection, RoutesList, ScaleSection, type EditorMode } from "./PlanPanel";
import { POWLOKA } from "@/lib/storage/names";

/** Dodatek do `<Button variant="ghost">` na pasku edytora (W4.5). */
const toolAction = "h-10 min-w-10 gap-1.5 px-2.5 text-foreground coarse:h-11 coarse:min-w-11";
/** Promień trafienia trasy i punktu w pikselach EKRANU (palec ~ 10 mm). */
const HIT_ROUTE_PX = 14;
const HIT_HANDLE_PX = 18;

/** Narzędzia w przełączniku (plan końcowy P1: wzór „jedna z kilku” zamiast wypełnionych przycisków) i ich klawisze. */
const MODES: { value: EditorMode; label: string; Icon: typeof Ruler }[] = [
  { value: "select", label: "Zaznacz", Icon: MousePointer2 },
  { value: "route", label: "Trasa", Icon: Spline },
  { value: "symbol", label: "Symbol", Icon: CircleDot },
  { value: "calibrate", label: "Skala", Icon: Ruler },
];
const MODE_KEYS: Record<string, EditorMode> = { v: "select", r: "route", s: "symbol", k: "calibrate" };
/** Promień trafienia symbolu (piksele ekranu) — symbol ma pierwszeństwo przed trasą pod nim. */
const HIT_SYMBOL_PX = 16;

/**
 * Edytor jednej analizy (faza 3): tryby „Zaznacz” (stuknięcie wybiera trasę, przeciąganie punktu poprawia
 * przebieg), „Trasa” (stuknięcia dodają punkty, „Zakończ” zapisuje) i „Skala” (dwa punkty + znana długość).
 * Przesuwanie i przybliżanie działa w każdym trybie — krótkie stuknięcie to akcja, ruch to przesunięcie.
 */
export function PlanEditor({ plan, onBack }: { plan: PlanData; onBack: () => void }) {
  const { project, routes, calibration } = plan;
  const pid = project.id;
  const canvas = useRef<PlanCanvasHandle>(null);
  const workUrl = usePlanImageUrl(project.work);
  // Oryginał wczytujemy tylko bez kopii roboczej albo gdy jej bajtów nie ma tu albo są złe — nie oba naraz.
  const needOriginal = !project.work || workUrl === null || workUrl === "bad";
  const imageUrl = usePlanImageUrl(needOriginal ? project.image : undefined);
  const shown = needOriginal ? imageUrl : workUrl;
  const url = shown === "bad" ? null : shown;
  const badImage = shown === "bad";

  const [mode, setMode] = useState<EditorMode>("select");
  // Telefon (plan wyglądu, Faza 3): edytor na pełny ekran — dolny pasek chowa się po `data-plan-full`.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-plan-full", "");
    return () => root.removeAttribute("data-plan-full");
  }, []);
  // Wysokość panelu na telefonie: mały (sam pasek sekcji), średni, duży — uchwyt nad panelem przełącza po kolei.
  const [panelSize, setPanelSize] = useState<PanelSize>("m");
  const panelHandle = usePanelHandle(setPanelSize);
  const [rotateHint, setRotateHint] = useState(() => showRotateHint(project.image.w, project.image.h));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<number[]>([]);
  const [draftSystem, setDraftSystem] = useState<SystemType>("cold");
  const [snap, setSnap] = useState(false);
  const [hover, setHover] = useState<PlanPoint | null>(null);
  const [calDraft, setCalDraft] = useState<PlanPoint[]>([]);
  /** Przeciągany punkt zaznaczonej trasy: punkty na czas ruchu, zapis dopiero po puszczeniu. */
  const [drag, setDrag] = useState<{ index: number; pts: number[] } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [proposals, setProposals] = useState<OcrProposal[]>([]);
  const [ocrRun, setOcrRun] = useState<OcrRun>({ state: "idle" });
  const [engineCached, setEngineCached] = useState<boolean | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  // Propozycje tras z koloru (faza 5): pipeta, kolor, tolerancja, instalacja i wyniki — tylko w edytorze.
  const [picking, setPicking] = useState(false);
  const [detectColor, setDetectColor] = useState<string | null>(null);
  const [tolerance, setTolerance] = useState(0.25);
  const [detectSystem, setDetectSystem] = useState<SystemType>("cold");
  const [detectRun, setDetectRun] = useState<DetectRun>({ state: "idle" });
  const [routeProposals, setRouteProposals] = useState<RouteProposal[]>([]);
  /** Numer przebiegu wyszukiwania — wynik anulowanego (albo starszego) przebiegu jest pomijany. */
  const detectRunRef = useRef(0);
  // Symbole (faza 6): rodzaj i instalacja nowego symbolu, zaznaczony symbol, propozycje kształtek.
  const [symbolType, setSymbolType] = useState<SymbolType>("outlet");
  const [symbolSystem, setSymbolSystem] = useState<SystemType | undefined>(undefined);
  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  const [fittings, setFittings] = useState<(FittingProposal & { id: string })[]>([]);
  // Zestawienie (faza 7) zamiast panelu narzędzi; wiersz podświetla swoje trasy i symbole na planie.
  const [showSummary, setShowSummary] = useState(false);
  const [highlight, setHighlight] = useState<{ key: string; ids: string[] } | null>(null);
  const undo = usePlansUndo();
  const mpp = metersPerPixel(calibration);

  // Czy silnik OCR jest już pobrany (do komunikatu o pierwszym pobraniu). Przy wyjściu przerywamy rozpoznawanie.
  useEffect(() => {
    let on = true;
    void import("@/lib/plans/ocr/ocrClient").then((m) => m.engineReady()).then((r) => { if (on) setEngineCached(r); }).catch(() => {});
    return () => {
      on = false;
      void import("@/lib/plans/ocr/ocrClient").then((m) => m.cancelOcr()).catch(() => {});
      void import("@/lib/plans/detect/detectClient").then((m) => m.releaseDetectCache()).catch(() => {});
    };
  }, []);

  // Każda analiza ma własny stos „Cofnij”.
  useEffect(() => { clearPlansUndo(); }, [pid]);
  // Trasa usunięta (np. „Cofnij” albo drugie urządzenie) — zaznaczenie znika.
  // Zaznaczenie znikniętej trasy/symbolu czyszczone w renderze, nie w efekcie (react-hooks/set-state-in-effect).
  if (selectedId && !routes.some((r) => r.id === selectedId)) setSelectedId(null);

  const shownRoutes = useMemo(
    () => (drag && selectedId ? routes.map((r) => (r.id === selectedId ? { ...r, pts: drag.pts } : r)) : routes),
    [routes, drag, selectedId],
  );
  const selected = routes.find((r) => r.id === selectedId) ?? null;
  const selectedSymbol = plan.symbols.find((s) => s.id === selectedSymbolId) ?? null;
  if (selectedSymbolId && !plan.symbols.some((s) => s.id === selectedSymbolId)) setSelectedSymbolId(null);

  const switchMode = useCallback((m: EditorMode) => {
    setMode(m);
    setPicking(false);
    setSelectedSymbolId(null);
    // Wybór narzędzia wraca z zestawienia do panelu narzędzi.
    setShowSummary(false);
    setHighlight(null);
    setDraft([]);
    setCalDraft([]);
    setHover(null);
    if (m !== "select") setSelectedId(null);
  }, []);

  const addDraftPoint = useCallback((p: PlanPoint) => {
    setDraft((d) => {
      if (d.length >= PLAN_ROUTE_POINTS_MAX * 2) return d;
      const q = snap && d.length >= 2 ? snapAngle({ x: d[d.length - 2], y: d[d.length - 1] }, p) : p;
      return [...d, Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10];
    });
  }, [snap]);

  const finishRoute = useCallback(() => {
    if (draft.length < 4) return;
    const route: PipeRoute = { id: newPlanId("route"), system: draftSystem, pts: draft, source: "manual", verified: true, at: Date.now() };
    stopPlansCapture();
    if (!savePlanEntity("r", pid, route)) { toast.error("Nie udało się zapisać trasy (limit 500 tras w analizie)"); return; }
    setDraft([]);
    setHover(null);
    setMode("select");
    setSelectedId(route.id);
  }, [draft, draftSystem, pid]);

  const deleteRoute = useCallback((id: string) => {
    stopPlansCapture();
    const removed = removePlanEntity("r", pid, id);
    if (removed) toastWithUndo("Usunięto trasę", () => savePlanEntity("r", pid, removed));
  }, [pid]);

  const deleteSymbol = useCallback((id: string) => {
    stopPlansCapture();
    const removed = removePlanEntity("s", pid, id);
    if (removed) toastWithUndo("Usunięto symbol", () => savePlanEntity("s", pid, removed));
  }, [pid]);

  const onTap = useCallback((p: PlanPoint) => {
    if (picking) {
      setPicking(false);
      void import("@/lib/plans/detect/detectClient").then((m) => m.sampleColor(project, p.x, p.y)).then((hex) => {
        if (!hex) { toast.error("W tym miejscu jest tło — stuknij dokładnie w linię rury"); return; }
        setDetectColor(hex);
        const known = plan.colors.find((c) => c.hex === hex);
        if (known) setDetectSystem(known.system);
      }).catch(() => toast.error("Nie udało się odczytać koloru"));
      return;
    }
    if (mode === "route") { addDraftPoint(p); return; }
    if (mode === "calibrate") { setCalDraft((c) => (c.length >= 2 ? [p] : [...c, p])); return; }
    if (mode === "symbol") {
      const s: DetectedSymbol = { id: newPlanId("sym"), type: symbolType, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, ...(symbolSystem ? { system: symbolSystem } : {}), manual: true, verified: true, at: Date.now() };
      stopPlansCapture();
      if (!savePlanEntity("s", pid, s)) toast.error("Nie udało się dodać symbolu (limit 1000 w analizie)");
      return;
    }
    const scale = canvas.current?.view().scale ?? 1;
    const sym = pickSymbol(plan.symbols, p, HIT_SYMBOL_PX / scale);
    setSelectedSymbolId(sym);
    setSelectedId(sym ? null : pickRoute(routes, p, HIT_ROUTE_PX / scale));
  }, [mode, addDraftPoint, routes, picking, project, plan.colors, plan.symbols, symbolType, symbolSystem, pid]);

  const onPressStart = useCallback((p: PlanPoint, scale: number) => {
    if (mode !== "select" || !selected) return false;
    const index = pickVertex(selected.pts, p, HIT_HANDLE_PX / scale);
    if (index < 0) return false;
    setDrag({ index, pts: selected.pts.slice() });
    return true;
  }, [mode, selected]);

  const onPressMove = useCallback((p: PlanPoint) => {
    setDrag((d) => {
      if (!d) return d;
      const pts = d.pts.slice();
      pts[d.index * 2] = Math.round(p.x * 10) / 10;
      pts[d.index * 2 + 1] = Math.round(p.y * 10) / 10;
      return { ...d, pts };
    });
  }, []);

  const onPressEnd = useCallback(() => {
    setDrag((d) => {
      if (d && selected) {
        stopPlansCapture();
        savePlanEntity("r", pid, { ...selected, pts: d.pts, at: selected.at });
      }
      return null;
    });
  }, [selected, pid]);

  const onKeyAction = useCallback((key: string, center: PlanPoint) => {
    if (key === "Escape") { if (mode !== "select" || selectedId) { switchMode("select"); setSelectedId(null); return true; } return false; }
    if (mode === "route") {
      if (key === " ") { addDraftPoint(center); return true; }
      if (key === "Backspace") { setDraft((d) => d.slice(0, -2)); return true; }
      if (key === "Enter") { finishRoute(); return true; }
    }
    if (mode === "symbol" && key === " ") { onTap(center); return true; }
    if (mode === "calibrate" && key === " ") { setCalDraft((c) => (c.length >= 2 ? [center] : [...c, center])); return true; }
    if (mode === "select" && selectedSymbolId && (key === "Delete" || key === "Backspace")) { deleteSymbol(selectedSymbolId); return true; }
    if (mode === "select" && selectedId && (key === "Delete" || key === "Backspace")) { deleteRoute(selectedId); return true; }
    return false;
  }, [mode, selectedId, selectedSymbolId, switchMode, addDraftPoint, finishRoute, deleteRoute, deleteSymbol, onTap]);

  const switchModeRef = useRef(switchMode);
  useEffect(() => { switchModeRef.current = switchMode; }, [switchMode]);
  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y i litery narzędzi — poza polami tekstowymi (tam działa cofanie przeglądarki).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable='true']"))) return;
      const k = e.key.toLowerCase();
      // Pojedyncze litery wybierają narzędzie: V zaznacz, R trasa, S symbol, K skala (jak w programach CAD).
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const m = MODE_KEYS[k];
        if (m && !e.repeat) { e.preventDefault(); switchModeRef.current(m); }
        return;
      }
      if (e.altKey) return;
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undoPlans(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redoPlans(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const saveCalibration = (meters: number) => {
    if (calDraft.length !== 2) return;
    stopPlansCapture();
    if (setPlanCalibration(pid, { a: calDraft[0], b: calDraft[1], meters, at: Date.now() })) {
      toast.success("Zapisano skalę — długości tras są teraz w metrach");
      switchMode("select");
    }
  };

  const clearCalibration = () => {
    const prev = calibration;
    stopPlansCapture();
    setPlanCalibration(pid, null);
    if (prev) toastWithUndo("Usunięto skalę — długości wróciły do pikseli", () => setPlanCalibration(pid, prev));
  };

  async function runOcr() {
    setOcrRun({ state: "running", label: "Przygotowuję…", value: 0 });
    try {
      // Kopia robocza (lżejsza), a gdy jej bajtów tu nie ma — oryginał.
      // Kopia robocza, a bez niej (albo z bajtami niezgodnymi z analizą) oryginał — zawsze po sprawdzeniu (W2).
      const work = project.work && await imageStore.get(project.work.ref);
      const rec = work && checkStoredPlanImage(work.bytes, project.work) ? work : await imageStore.get(project.image.ref);
      if (!rec) throw new Error("Obrazu planu nie ma na tym urządzeniu.");
      if (!checkStoredPlanImage(rec.bytes, rec === work ? project.work : project.image)) throw new Error("Obraz planu na tym urządzeniu jest uszkodzony albo niezgodny z analizą.");
      const { recognizePlan } = await import("@/lib/plans/ocr/ocrClient");
      const LABEL = { download: "Pobieram silnik OCR…", start: "Uruchamiam silnik OCR…", recognize: "Odczytuję opisy" } as const;
      const lines = await recognizePlan(new Blob([rec.bytes], { type: rec.type }), project.image.w, (p) =>
        setOcrRun({ state: "running", label: p.detail ? `${LABEL[p.stage]} — ${p.detail}` : LABEL[p.stage], value: p.value }));
      setEngineCached(true);
      const saved = plan.texts;
      // Tylko napisy, które coś znaczą dla zestawienia, i nie te już zatwierdzone w tym samym miejscu.
      const next = lines
        .filter((l) => interpretOcrText(l.raw))
        .map((l): OcrProposal => ({ id: newPlanId("text"), raw: l.raw, text: l.raw, box: [l.box.x, l.box.y, l.box.w, l.box.h], confidence: l.confidence }))
        .filter((p) => !saved.some((t) => overlapRatio(rect(t.box), rect(p.box)) > 0.5));
      setProposals(next);
      setOcrRun({ state: "idle" });
      toast.success(next.length ? `Odczytano ${next.length} opisów do sprawdzenia` : "Nie znaleziono średnic ani oznaczeń — sprawdź, czy plan jest wyraźny");
    } catch (e) {
      if ((e as Error).name === "OcrCancelled" || (e as Error).message.startsWith("Przerwano")) { setOcrRun({ state: "idle" }); return; }
      setOcrRun({ state: "error", message: (e as Error).message || "Rozpoznawanie się nie udało." });
    }
  }

  const cancelOcrRun = () => { void import("@/lib/plans/ocr/ocrClient").then((m) => m.cancelOcr()); setOcrRun({ state: "idle" }); };

  const toText = (p: OcrProposal): DetectedText => ({ id: p.id, raw: p.raw, text: p.text.trim(), box: p.box, confidence: p.confidence, verified: true, at: Date.now() });
  const acceptProposal = (p: OcrProposal) => {
    stopPlansCapture();
    if (savePlanEntity("t", pid, toText(p))) setProposals((list) => list.filter((x) => x.id !== p.id));
  };
  const acceptSure = () => {
    stopPlansCapture();
    const sure = proposals.filter((p) => p.confidence >= OCR_SURE && interpretOcrText(p.text));
    for (const p of sure) savePlanEntity("t", pid, toText(p));
    setProposals((list) => list.filter((x) => !sure.includes(x)));
  };
  const removeText = (id: string) => {
    stopPlansCapture();
    const removed = removePlanEntity("t", pid, id);
    if (removed) toastWithUndo("Usunięto opis", () => savePlanEntity("t", pid, removed));
  };

  async function runDetect() {
    if (!detectColor) return;
    const run = ++detectRunRef.current;
    setDetectRun({ state: "running" });
    try {
      const { detectRoutes } = await import("@/lib/plans/detect/detectClient");
      const found = await detectRoutes(project, plan.texts, detectColor, tolerance);
      if (detectRunRef.current !== run) return;
      setRouteProposals(found.map((l) => ({ id: newPlanId("route"), pts: l.pts, confidence: l.confidence })));
      setDetectRun({ state: "idle" });
      if (!found.length) toast("Nie znaleziono linii w tym kolorze — zwiększ tolerancję albo wskaż kolor jeszcze raz");
    } catch (e) {
      if (detectRunRef.current !== run) return;
      setDetectRun({ state: "error", message: (e as Error).message || "Wyszukiwanie tras się nie udało." });
    }
  }

  /** Dodaje propozycje jako trasy „do weryfikacji” i zapamiętuje kolor warstwy → instalacja. */
  const addProposals = (list: readonly RouteProposal[]) => {
    stopPlansCapture();
    let added = 0;
    for (const p of list) {
      const route: PipeRoute = { id: p.id, system: detectSystem, pts: p.pts, source: "auto", confidence: p.confidence, verified: false, at: Date.now() + added };
      if (savePlanEntity("r", pid, route)) added++;
    }
    if (detectColor) setPlanColors(pid, [{ hex: detectColor, system: detectSystem }, ...plan.colors.filter((c) => c.hex !== detectColor)]);
    setRouteProposals((cur) => cur.filter((x) => !list.includes(x)));
    if (added < list.length) toast.error("Część tras nie zmieściła się (limit 500 w analizie)");
  };

  const proposeFittingsNow = () => {
    const scale = canvas.current?.view().scale ?? 1;
    const found = proposeFittings(routes, plan.symbols, Math.max(6, HIT_SYMBOL_PX / scale));
    setFittings(found.map((f) => ({ ...f, id: newPlanId("sym") })));
    if (!found.length) toast("Brak nowych kolan ani trójników — trasy są proste albo symbole już stoją");
  };
  const addFittings = (list: readonly (FittingProposal & { id: string })[]) => {
    stopPlansCapture();
    for (const f of list) savePlanEntity("s", pid, { id: f.id, type: f.type, x: f.x, y: f.y, system: f.system, confidence: f.confidence, manual: false, verified: false, at: Date.now() });
    setFittings((cur) => cur.filter((x) => !list.includes(x)));
  };

  const suggestions = useMemo(
    () => (selected ? suggestDiameters(selected, plan.texts, Math.max(40, Math.hypot(project.image.w, project.image.h) * 0.03)) : []),
    [selected, plan.texts, project.image.w, project.image.h],
  );

  // Plany są zakładką Pracy: nad edytorem stoją główka i zakładki, więc na komputerze płótno (wysokość okna
  // minus pasek) zaczynałoby się w połowie ekranu. Po otwarciu analizy strona przewija się do edytora.
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.matchMedia?.("(min-width: 640px)").matches) sectionRef.current?.scrollIntoView({ block: "start" });
  }, [project.id]);

  const hint = picking ? "Stuknij linię rury, żeby pobrać jej kolor" : mode === "symbol" ? "Stuknij miejsce symbolu" : mode === "route" ? "Stuknij kolejne punkty rury" : mode === "calibrate" ? "Stuknij dwa końce znanego wymiaru" : "Stuknij trasę, żeby ją zaznaczyć";

  return (
    // Na telefonie `fixed inset-0`: płótno nie dzieli ekranu z główką kartki, paskiem u góry i dolnym paskiem.
    <section ref={sectionRef} aria-label={`Analiza: ${project.name}`} className="sm:scroll-mt-24 flex flex-col overflow-hidden bg-card max-sm:fixed max-sm:inset-0 max-sm:z-overlay max-sm:pt-[env(safe-area-inset-top)] max-sm:pb-[env(safe-area-inset-bottom)] sm:h-[calc(100dvh-7rem)] sm:min-h-112 sm:rounded-card sm:border sm:border-border/60" data-testid="plan-editor">
      <div className="flex flex-wrap items-center gap-1 border-b border-border/60 px-1.5 py-1">
        <Button type="button" onClick={onBack} variant="ghost" className={toolAction} aria-label="Wróć do listy analiz">
          <ArrowLeft className="size-4" aria-hidden /><span className="hidden sm:inline">Analizy</span>
        </Button>
        {renaming ? (
          <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); setRenaming(false); }}>
            <input
              autoFocus defaultValue={project.name} maxLength={PLAN_NAME_MAX} aria-label="Nazwa analizy"
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== project.name) renamePlan(pid, v); setRenaming(false); }}
              onKeyDown={(e) => { if (e.key === "Escape") { e.currentTarget.value = project.name; setRenaming(false); } }}
              className="h-10 w-full rounded-field border border-border bg-background px-2 font-display text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11"
            />
          </form>
        ) : (
          <h2 className="flex min-w-0 flex-1 items-center gap-1 px-1 font-display text-base">
            <span className="truncate">{project.name}</span>
            <Button type="button" onClick={() => setRenaming(true)} variant="ghost" className={cn(toolAction, "h-8 min-w-8 px-1 text-muted-foreground [&_svg]:size-3.5")} aria-label="Zmień nazwę analizy">
              <Pencil className="size-3.5" aria-hidden />
            </Button>
          </h2>
        )}
        <Button type="button" onClick={undoPlans} disabled={!undo.undo} variant="ghost" className={toolAction} aria-label="Cofnij" title={`Cofnij (${modShortcut("Z")})`}><Undo2 className="size-4" aria-hidden /></Button>
        <Button type="button" onClick={redoPlans} disabled={!undo.redo} variant="ghost" className={toolAction} aria-label="Ponów" title={`Ponów (${modShortcut("Y")})`}><Redo2 className="size-4" aria-hidden /></Button>
        <span aria-hidden className="mx-0.5 hidden h-6 w-px bg-border sm:block" />
        {/* Na telefonie przybliża szczypanie — pasek zostawia miejsce na nazwę analizy. */}
        <Button type="button" onClick={() => canvas.current?.zoomBy(0.8)} variant="ghost" className={cn(toolAction, "hidden sm:inline-flex")} aria-label="Oddal"><Minus className="size-4" aria-hidden /></Button>
        <Button type="button" onClick={() => canvas.current?.zoomBy(1.25)} variant="ghost" className={cn(toolAction, "hidden sm:inline-flex")} aria-label="Przybliż"><Plus className="size-4" aria-hidden /></Button>
        <Button type="button" onClick={() => canvas.current?.fit()} variant="ghost" className={toolAction} aria-label="Dopasuj do ekranu" title="Dopasuj do ekranu (0)">
          <ScanSearch className="size-4" aria-hidden />
        </Button>
      </div>

      {/* Narzędzia: przełącznik „jedna z kilku” (W-1) — na 390 px cztery pozycje i „Zestawienie” mieszczą się w jednym
          wierszu (ikona nad krótką etykietą). Wypełniony kolor zostaje dla głównej akcji panelu. */}
      <div className="flex items-stretch gap-1.5 border-b border-border/60 px-1.5 py-1.5">
        <Segmented label="Narzędzie" options={MODES} value={mode} onChange={switchMode} className="min-w-0 flex-1 sm:max-w-md" />
        <Button type="button" variant="ghost" aria-pressed={showSummary} onClick={() => { setShowSummary((v) => !v); setHighlight(null); }}
          className={cn("h-auto shrink-0 flex-col gap-1 rounded-field border border-transparent px-2 py-2.5 text-xs font-semibold text-muted-foreground sm:ml-auto",
            showSummary && "border-primary/40 bg-card text-primary-ink shadow-elevation-1")}>
          <ClipboardList className="size-4" aria-hidden />Zestawienie
        </Button>
      </div>
      <p className="truncate border-b border-border/60 px-3 py-1.5 ui-hint" aria-live="polite" data-testid="plan-hint">
        {hint}<span className="max-sm:hidden"> · klawisze V R S K</span>
      </p>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="relative min-h-0 flex-1">
          {rotateHint && (
            <p className="absolute inset-x-2 top-2 z-raised flex items-center gap-2 rounded-card border border-border/60 bg-card/95 px-3 py-2 text-xs shadow-elevation-2 sm:hidden" role="status">
              <RotateCw className="size-4 shrink-0 text-primary-ink" aria-hidden />
              <span className="min-w-0 flex-1">Plan jest poziomy — obróć telefon, będzie większy.</span>
              <Button type="button" onClick={() => { dismissRotateHint(); setRotateHint(false); }} variant="ghost" className={cn(toolAction, "h-8 min-w-8 px-1")} aria-label="Zamknij podpowiedź">
                <X className="size-4" aria-hidden />
              </Button>
            </p>
          )}
          <PlanCanvas
            ref={canvas}
            url={url}
            badImage={badImage}
            width={project.image.w}
            height={project.image.h}
            onTap={onTap}
            onHover={mode === "route" && draft.length >= 2 ? setHover : undefined}
            onPressStart={onPressStart}
            onPressMove={onPressMove}
            onPressEnd={onPressEnd}
            onKeyAction={onKeyAction}
            crosshair={mode !== "select"}

            cursor={picking ? "copy" : mode === "select" ? "default" : "crosshair"}
            label={`Plan ${project.name}. ${hint}. Przesuwaj palcem albo strzałkami, przybliżaj dwoma palcami, kółkiem albo klawiszami plus i minus, zero dopasowuje do ekranu.`}
          >
            {(scale) => (
              <PlanOverlay
                scale={scale} routes={shownRoutes} mpp={mpp} selectedId={selectedId}
                draft={mode === "route" ? draft : null} hover={hover} draftSystem={draftSystem}
                calibration={mode === "route" ? null : calibration} calDraft={mode === "calibrate" ? calDraft : []} showHandles={mode === "select"}
                texts={plan.texts} proposals={proposals} focusId={focusId}
                routeProposals={routeProposals} proposalColor={detectColor}
                symbols={plan.symbols} selectedSymbolId={selectedSymbolId} fittings={fittings} highlightIds={highlight?.ids ?? null}
              />
            )}
          </PlanCanvas>
        </div>
        <aside aria-label="Panel analizy" className={cn("shrink-0 overflow-y-auto border-t border-border/60 sm:max-h-[45%] lg:max-h-none lg:border-l lg:border-t-0", PANEL_HEIGHT[panelSize])}>
          <Button
            type="button"
            variant="ghost"
            {...panelHandle}
            className="sticky top-0 z-raised flex h-11 w-full touch-none items-center justify-center rounded-none bg-card hover:bg-card sm:hidden"
            aria-label={`Wysokość panelu: ${PANEL_LABEL[panelSize]} — zmień`}
          >
            <span aria-hidden className="h-1 w-10 rounded-full bg-muted-foreground/40" />
          </Button>
          {showSummary ? <MaterialsPanel plan={plan} highlight={highlight?.key ?? null} onHighlight={(key, ids) => setHighlight(key ? { key, ids } : null)} /> : <>
          {mode === "route" && (
            <DraftSection draft={draft} mpp={mpp} system={draftSystem} onSystem={setDraftSystem} snap={snap} onSnap={setSnap}
              onUndoPoint={() => setDraft((d) => d.slice(0, -2))} onFinish={finishRoute} onCancel={() => switchMode("select")} />
          )}
          {mode !== "route" && (
            <ScaleSection mode={mode} calibration={calibration} calDraft={calDraft} mpp={mpp}
              onStart={() => switchMode("calibrate")} onSave={saveCalibration} onCancel={() => switchMode("select")} onClear={clearCalibration} />
          )}
          {mode === "symbol" && <SymbolPlaceSection type={symbolType} onType={setSymbolType} system={symbolSystem} onSystem={setSymbolSystem} />}
          {mode === "select" && selectedSymbol && (
            <SymbolSection symbol={selectedSymbol} onChange={(s) => { stopPlansCapture(); savePlanEntity("s", pid, s); }} onDelete={() => deleteSymbol(selectedSymbol.id)} />
          )}
          {mode === "select" && selected && (
            <RouteSection route={selected} mpp={mpp} onChange={(r) => { stopPlansCapture(); savePlanEntity("r", pid, r); }} onDelete={() => deleteRoute(selected.id)}
              suggestions={suggestions} onFocusText={setFocusId} />
          )}
          {mode === "select" && (
            <DetectSection picking={picking} onPick={setPicking} color={detectColor} tolerance={tolerance} onTolerance={setTolerance}
              system={detectSystem} onSystem={setDetectSystem} run={detectRun} proposals={routeProposals} mpp={mpp} focusId={focusId} onFocus={setFocusId}
              onDetect={() => void runDetect()}
              onCancel={() => { detectRunRef.current++; void import("@/workers/planDetect").then((m) => m.cancelDetect()); setDetectRun({ state: "idle" }); }} onAdd={(p) => addProposals([p])} onReject={(id) => setRouteProposals((l) => l.filter((p) => p.id !== id))}
              onAddAll={() => addProposals(routeProposals)} />
          )}
          {mode === "select" && (
            <OcrSection run={ocrRun} engineCached={engineCached} proposals={proposals} texts={plan.texts} focusId={focusId} onFocus={setFocusId}
              onRun={() => void runOcr()} onCancel={cancelOcrRun} onEdit={(id, text) => setProposals((l) => l.map((p) => (p.id === id ? { ...p, text } : p)))}
              onAccept={acceptProposal} onReject={(id) => setProposals((l) => l.filter((p) => p.id !== id))} onAcceptSure={acceptSure} onRemoveText={removeText} />
          )}
          {(mode === "select" || mode === "symbol") && (
            <FittingsSection proposals={fittings} symbols={plan.symbols} routesCount={routes.length} selectedId={selectedSymbolId} focusId={focusId} onFocus={setFocusId}
              onPropose={proposeFittingsNow} onAdd={(f) => addFittings([f])} onReject={(id) => setFittings((l) => l.filter((f) => f.id !== id))}
              onAddAll={() => addFittings(fittings)} onSelect={(id) => { if (mode !== "select") switchMode("select"); setSelectedId(null); setSelectedSymbolId(id); }} />
          )}
          {mode === "select" && <RoutesList routes={routes} mpp={mpp} selectedId={selectedId} onSelect={setSelectedId} />}
          </>}
        </aside>
      </div>
    </section>
  );
}

type PanelSize = "s" | "m" | "l";
const PANEL_ORDER: PanelSize[] = ["s", "m", "l"];

/**
 * Uchwyt panelu na telefonie: przeciągnięcie w górę powiększa, w dół zmniejsza (stopień na 40 px), stuknięcie
 * przełącza po kolei jak dotąd. Klik po przeciągnięciu jest pomijany (`dragged`).
 */
function usePanelHandle(setSize: (f: (s: PanelSize) => PanelSize) => void) {
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent) => { start.current = e.clientY; dragged.current = false; },
    onPointerUp: (e: React.PointerEvent) => {
      const y0 = start.current;
      start.current = null;
      if (y0 === null) return;
      const steps = Math.trunc((y0 - e.clientY) / 40);
      if (!steps) return;
      dragged.current = true;
      setSize((s) => PANEL_ORDER[Math.max(0, Math.min(2, PANEL_ORDER.indexOf(s) + steps))]);
    },
    onClick: () => {
      if (dragged.current) { dragged.current = false; return; }
      setSize((v) => (v === "s" ? "m" : v === "m" ? "l" : "s"));
    },
  };
}
const PANEL_HEIGHT: Record<PanelSize, string> = { s: "max-sm:h-[18%]", m: "max-sm:h-[45%]", l: "max-sm:h-[75%]" };
const PANEL_LABEL: Record<PanelSize, string> = { s: "mała", m: "średnia", l: "duża" };

const ROTATE_HINT_KEY = POWLOKA.plansRotateHint;
/** Raz: poziomy plan na pionowym telefonie zajmuje wąski pas — podpowiedź, żeby obrócić. */
function showRotateHint(w: number, h: number): boolean {
  if (typeof window === "undefined" || window.innerWidth >= 640 || window.innerHeight <= window.innerWidth || w < h * 1.3) return false;
  try { return !localStorage.getItem(ROTATE_HINT_KEY); } catch { return false; }
}
function dismissRotateHint() {
  try { localStorage.setItem(ROTATE_HINT_KEY, "1"); } catch { /* bez pamięci — podpowiedź wróci */ }
}

const rect = (b: readonly [number, number, number, number]) => ({ x: b[0], y: b[1], w: b[2], h: b[3] });
