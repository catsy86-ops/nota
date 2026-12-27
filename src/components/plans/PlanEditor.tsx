import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CircleDot, ClipboardList, Contrast, Download, DraftingCompass, Eye, EyeOff, MapPin, Minus, MousePointer2, Pencil, Plus, Redo2, RotateCw, Ruler, ScanSearch, Spline, Undo2, X } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { Progress } from "@/components/ui/progress";
import { usePlanBitmap, usePlanDetail } from "./planBitmap";
import { PlanBackground } from "./PlanBackground";
import { metersPerPixel, pickRoute, pickVertex } from "@/lib/plans/geometry";
import { PLAN_NAME_MAX, type PlanPoint } from "@/lib/plans/model";
import type { Viewport } from "@/lib/plans/viewport";
import { clearPlansUndo, redoPlans, renamePlan, savePlanEntity, setPlanAlign, setPlanCalibration, setPlanLayers, usePlan, usePlans, stopPlansCapture, undoPlans, usePlansUndo } from "@/lib/plans/plansStore";
import { scaleCalibration } from "@/lib/plans/scale";
import { defaultResolution, exportResolutions } from "@/lib/plans/exportResolution";
import { imageStore } from "@/lib/imageStore";
import { searchPlan, type PlanHit } from "@/lib/plans/search";
import { usePlanText } from "./usePlanText";
import { SearchSection } from "./PlanSearch";
import type { PlanData } from "@/lib/plans/yPlans";
import { modShortcut } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { PlanCanvas, type PlanCanvasHandle, type PlanImageStatus } from "./PlanCanvas";
import { PlanOverlay } from "./PlanOverlay";
import { OcrSection } from "./OcrPanel";
import { DetectSection } from "./DetectPanel";
import { FittingsSection, SymbolPlaceSection, SymbolSection } from "./SymbolPanel";
import { MaterialsPanel } from "./MaterialsPanel";
import { pickSymbol } from "@/lib/plans/fittings";
import { suggestDiameters } from "@/lib/plans/assign";
import { DraftSection, RouteSection, RoutesList, ScaleSection, type EditorMode } from "./PlanPanel";
import { POWLOKA } from "@/lib/storage/names";
import { defineKey, readKey, writeKey } from "@/lib/storage/keys";
import { GO_CHORD_WINDOW_MS } from "@/lib/goChord";
import { useCalibrateTool } from "./tools/useCalibrateTool";
import { useDetectTool } from "./tools/useDetectTool";
import { useOcrTool } from "./tools/useOcrTool";
import { usePanelHandle, type PanelSize } from "./tools/usePanelHandle";
import { removeWithUndo } from "./tools/removeWithUndo";
import { useRouteTool } from "./tools/useRouteTool";
import { useSymbolTool } from "./tools/useSymbolTool";
import { useMeasureTool } from "./tools/useMeasureTool";
import { deletePoint, insertPoint } from "@/lib/plans/routeEdit";
import { MeasureSection } from "./MeasurePanel";
import { Magnifier } from "./Magnifier";
import { useMarkTool } from "./tools/useMarkTool";
import { MarkEditSection, MarkSection } from "./MarksPanel";
import { LayersSection } from "./LayersPanel";
import { DrawingToolsSection } from "./DrawingToolsPanel";
import { useDxfResult } from "./useDxfResult";
import { CompareLayer, type CompareMode } from "./CompareLayer";
import { CompareSection } from "./ComparePanel";
import { compose, defaultAlign, segmentDiff, similarity, transformSegments, type Mat } from "@/lib/plans/compare";
import { fitWithin } from "@/lib/imagePrepare";
import { pickMark } from "@/lib/plans/marks";
import { MARK_PARAM } from "@/lib/plans/pinIndex";
import { withFaultStates, withoutDeadLinks } from "@/lib/plans/pinIndex";
import { pinFaultStates } from "@/lib/study/faults";
import { localDayKey } from "@/lib/dayDone";
import { useNow } from "@/lib/dayClock";
import { Checkbox } from "@/components/ui/checkbox";
import { useStudyReady } from "@/lib/study/data";
import { useSiteDirectory, useStudySlice } from "@/lib/study/studyProjection";
import { openJournalEdit } from "@/lib/study/entrySheet";
import { isElectricSystem, type PlanMark } from "@/lib/plans/model";
import { usePlanTrades } from "./planTrades";
import { toast } from "sonner";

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
  { value: "measure", label: "Pomiar", Icon: DraftingCompass },
  { value: "mark", label: "Oznacz", Icon: MapPin },
];
const MODE_KEYS: Record<string, EditorMode> = { v: "select", r: "route", s: "symbol", k: "calibrate", m: "measure", o: "mark" };
/** Promień trafienia znacznika (piksele ekranu) — znacznik leży nad trasą i symbolem, więc ma pierwszeństwo. */
const HIT_MARK_PX = 16;
/** Promień trafienia symbolu (piksele ekranu) — symbol ma pierwszeństwo przed trasą pod nim. */
const HIT_SYMBOL_PX = 16;

/**
 * Edytor jednej analizy (faza 3): tryby „Zaznacz” (stuknięcie wybiera trasę, przeciąganie punktu poprawia
 * przebieg), „Trasa” (stuknięcia dodają punkty, „Zakończ” zapisuje) i „Skala” (dwa punkty + znana długość).
 * Przesuwanie i przybliżanie działa w każdym trybie — krótkie stuknięcie to akcja, ruch to przesunięcie.
 */
export function PlanEditor({ plan, onBack, onOpenPlan, onNewVersion }: {
  plan: PlanData;
  onBack: () => void;
  /** Otwarcie innej analizy (wersja z listy, P7). */
  onOpenPlan?: (pid: string) => void;
  /** „Nowa wersja planu” (P7) — okno importu w widoku Planów. */
  onNewVersion?: () => void;
}) {
  const { project, routes, calibration } = plan;
  const pid = project.id;
  const trades = usePlanTrades();
  const canvas = useRef<PlanCanvasHandle>(null);
  const work = usePlanBitmap(project.work);
  // Oryginał jako podkład tylko bez kopii roboczej albo gdy jej bajtów nie ma tu albo są złe — nie oba naraz.
  const needOriginal = !project.work || work === null || work === "bad";
  const original = usePlanBitmap(needOriginal ? project.image : undefined);
  const base = needOriginal ? original : work;
  const status: PlanImageStatus = base === undefined ? "loading" : base === null ? "missing" : base === "bad" ? "bad" : "ready";
  // Ostre kafle przy dużym powiększeniu: z PDF (P3), a bez niego z oryginału, gdy podkładem jest kopia robocza (P2).
  const detail = usePlanDetail(project.image, !needOriginal, plan.source, plan.layers);
  const [invert, setInvert] = useState(() => readKey(INVERT_KEY));
  const toggleInvert = () => { setInvert(!invert); writeKey(INVERT_KEY, !invert); };

  const [mode, setMode] = useState<EditorMode>("select");
  // Telefon (plan wyglądu, Faza 3): edytor na pełny ekran — dolny pasek chowa się po `data-plan-full`.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-plan-full", "");
    return () => root.removeAttribute("data-plan-full");
  }, []);
  const [panelSize, setPanelSize] = useState<PanelSize>("m");
  const panelHandle = usePanelHandle(setPanelSize);
  const [rotateHint, setRotateHint] = useState(() => showRotateHint(project.image.w, project.image.h));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  /** Przeciągany punkt zaznaczonej trasy: punkty na czas ruchu, zapis dopiero po puszczeniu. */
  const [drag, setDrag] = useState<{ index: number; pts: number[] } | null>(null);
  /** Wybrany punkt zaznaczonej trasy (P4): „Wstaw punkt obok” i „Usuń punkt” w panelu. */
  const [vertex, setVertex] = useState<{ routeId: string; index: number } | null>(null);
  /** Przeciągany zaznaczony symbol (P4): pozycja na czas ruchu, zapis po puszczeniu. */
  const [symDrag, setSymDrag] = useState<PlanPoint | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  // Zestawienie (faza 7) zamiast panelu narzędzi; wiersz podświetla swoje trasy i symbole na planie.
  const [showSummary, setShowSummary] = useState(false);
  const [highlight, setHighlight] = useState<{ key: string; ids: string[] } | null>(null);
  const undo = usePlansUndo();
  const mpp = metersPerPixel(calibration);

  // Tekst rysunku PDF (P3): szukanie i skala „1:50” z opisu arkusza.
  const planText = usePlanText(plan.source, project.image.w, plan.layers);
  const dxf = useDxfResult(plan.source?.kind === "dxf" ? plan.source : null);
  const dxfLayers = dxf?.layers ?? null;

  // Wersje i porównanie (P7): druga wersja nad podkładem, wyrównanie (`v␁pid`) i różnica.
  const plans = usePlans();
  const [otherId, setOtherId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<CompareMode>("curtain");
  const [curtain, setCurtain] = useState(0.5);
  const [aligning, setAligning] = useState<PlanPoint[] | null>(null);
  const otherPlan = usePlan(otherId);
  const other = otherPlan && otherPlan.project.id !== pid ? otherPlan : null;
  const otherBase = usePlanBitmap(other ? (other.project.work ?? other.project.image) : undefined);
  const otherText = usePlanText(other?.source ?? null, other?.project.image.w ?? 0, other?.layers ?? null);
  const compareM: Mat = useMemo(
    () => (other ? (plan.align?.to === other.project.id ? plan.align.m : defaultAlign(project.image, other.project.image)) : [1, 0, 0, 1, 0, 0]),
    [other, plan.align, project.image],
  );
  const shownMode: CompareMode = aligning ? "overlay" : compareMode;
  const vectorDiff = useMemo(() => {
    if (!other || shownMode !== "diff" || planText.state !== "ready" || otherText.state !== "ready" || !planText.segments.length || !otherText.segments.length) return null;
    return segmentDiff(planText.segments, transformSegments(otherText.segments, compareM), Math.max(1, project.image.w / 2000));
  }, [other, shownMode, planText, otherText, compareM, project.image.w]);
  const [rasterDiff, setRasterDiff] = useState<{ key: string; bmp: ImageBitmap } | null>(null);
  const rasterKey = other && shownMode === "diff" && !vectorDiff && base instanceof ImageBitmap && otherBase instanceof ImageBitmap ? `${other.project.id}|${compareM.join(",")}` : "";
  useEffect(() => {
    if (!rasterKey || !(base instanceof ImageBitmap) || !(otherBase instanceof ImageBitmap) || !other) return;
    let live = true;
    void (async () => {
      const { width, height } = fitWithin(project.image.w, project.image.h, 2048);
      const draw = (fn: (ctx: CanvasRenderingContext2D) => void) => {
        const c = document.createElement("canvas");
        c.width = width; c.height = height;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.fillStyle = "white"; ctx.fillRect(0, 0, width, height);
        fn(ctx);
        const data = ctx.getImageData(0, 0, width, height).data;
        c.width = c.height = 0;
        return data;
      };
      const s = width / project.image.w;
      const cur = draw((ctx) => ctx.drawImage(base, 0, 0, width, height));
      const oth = draw((ctx) => {
        ctx.setTransform(s, 0, 0, s, 0, 0);
        ctx.transform(...compareM);
        const r = other.project.image.w / otherBase.width;
        ctx.drawImage(otherBase, 0, 0, otherBase.width * r, otherBase.height * r);
      });
      const { diffInWorker } = await import("@/workers/planDetect");
      const out = await diffInWorker(cur, oth);
      const bmp = await createImageBitmap(new ImageData(new Uint8ClampedArray(out), width, height));
      if (live) setRasterDiff((prev) => { prev?.bmp.close(); return { key: rasterKey, bmp }; }); else bmp.close();
    })().catch(() => undefined);
    return () => { live = false; };
  }, [rasterKey, base, otherBase, other, compareM, project.image.w, project.image.h]);
  const diffInfo = !other || shownMode !== "diff" ? null
    : vectorDiff ? `Linie: dodane ${vectorDiff.added.length / 4}, usunięte ${vectorDiff.removed.length / 4}, bez zmian ${vectorDiff.same}`
      : "Różnica obrazów: zielone — tylko w bieżącej wersji, czerwone — tylko w drugiej";
  const alignTap = (p: PlanPoint) => {
    const pts = [...(aligning ?? []), p];
    if (pts.length < 4 || !other) { setAligning(pts); return; }
    // Punkty 0 i 2 — na bieżącej wersji, 1 i 3 — te same miejsca na drugiej (w obecnym wyrównaniu).
    const s = similarity(pts[1], pts[3], pts[0], pts[2]);
    if (s) { stopPlansCapture(); setPlanAlign(pid, { to: other.project.id, m: compose(s, compareM) }); }
    else toast.error("Wybierz dwa różne punkty");
    setAligning(null);
  };
  const [query, setQuery] = useState("");
  const [hitId, setHitId] = useState<string | null>(null);
  const pdfItems = planText.state === "ready" ? planText.items : NO_TEXT;
  const hits = useMemo(() => searchPlan(query, pdfItems, plan.texts), [query, pdfItems, plan.texts]);
  const showHit = (h: PlanHit) => { setHitId(h.id); canvas.current?.show(h.box); };
  const drawingScale = planText.state === "ready" ? planText.scale : null;
  const drawingCal = drawingScale && plan.source?.kind === "pdf" ? scaleCalibration(drawingScale, project.image, plan.source.pageW, 0) : null;
  // Propozycja znika, gdy kalibracja już jest z tej skali (ten sam odcinek i długość).
  const drawingUsed = !!drawingCal && !!calibration && calibration.meters === drawingCal.meters
    && calibration.a.x === 0 && calibration.a.y === 0 && calibration.b.x === drawingCal.b.x && calibration.b.y === 0;
  const useDrawingScale = () => {
    const c = drawingScale && plan.source?.kind === "pdf" ? scaleCalibration(drawingScale, project.image, plan.source.pageW) : null;
    if (c) { stopPlansCapture(); setPlanCalibration(pid, c); }
  };

  // Narzędzia (plan końcowy P1): każde trzyma własny stan i zapis w `tools/`, edytor tylko przełącza i rysuje.
  const route = useRouteTool(pid, (id) => { setMode("select"); setSelectedId(id); });
  // Ref zamiast `switchMode` (zdefiniowanego niżej): zapis skali wraca do „Zaznacz” z pełnym czyszczeniem stanu narzędzi.
  const switchModeRef = useRef<(m: EditorMode) => void>(() => {});
  const cal = useCalibrateTool(pid, calibration, () => switchModeRef.current("select"));
  const sym = useSymbolTool(pid);
  const ocr = useOcrTool(project, plan.texts);
  const detect = useDetectTool(project, plan.texts, plan.colors);
  // Pomiar (P4): przyciąganie do odcinków rysunku PDF, tras i zapisanych pomiarów.
  const snapLines = useMemo(() => [...routes.map((r) => r.pts), ...plan.marks.map((m) => m.pts)], [routes, plan.marks]);
  const measure = useMeasureTool(pid, snapLines, planText.state === "ready" ? planText.segments : null);
  // Znaczniki (P5): narzędzie „Oznacz”, zaznaczony znacznik i widoczność wszystkich znaczników.
  // Link z wpisu Dziennika („Pokaż na planie”): `?znacznik=<id>` zaznacza znacznik od razu, a pokazuje go, gdy plan jest gotowy.
  const [markFromUrl] = useState(() => new URLSearchParams(window.location.search).get(MARK_PARAM));
  const [selectedMarkId, setSelectedMarkId] = useState<string | null>(markFromUrl);
  const [showMarks, setShowMarks] = useState(true);
  const markTool = useMarkTool(pid, setSelectedMarkId);
  const selectedMark = plan.marks.find((m) => m.id === selectedMarkId) ?? null;
  const siteDir = useSiteDirectory();
  const journal = useStudySlice((s) => s.journal);
  const siteEntries = useMemo(
    () => [...journal].filter((e) => !project.siteId || e.siteId === project.siteId).sort((a, b) => b.at - a.at),
    [journal, project.siteId],
  );
  const linkedEntry = selectedMark?.entryId ? journal.find((e) => e.id === selectedMark.entryId) ?? null : null;
  // Wpis usunięty z Dziennika zostawia w pinezce martwe `entryId` — rysujemy ją wtedy jak niepołączoną (zapis w Yjs bez zmian).
  const studyReady = useStudyReady();
  // PL1: stan usterki na pinezce; dzień z zegara doby, żeby termin przechodził w „po terminie” o północy.
  const today = localDayKey(new Date(useNow(0)));
  const pinStates = useMemo(() => pinFaultStates(journal, today), [journal, today]);
  const [hideFixed, setHideFixed] = useState(false);
  const marksShown = useMemo(() => {
    if (!studyReady) return plan.marks;
    const live = new Set(journal.map((e) => e.id));
    return withFaultStates(withoutDeadLinks(plan.marks, live), pinStates, hideFixed);
  }, [plan.marks, journal, studyReady, pinStates, hideFixed]);
  const fixedPins = useMemo(() => plan.marks.filter((m) => m.entryId && pinStates.get(m.entryId) === "fixed").length, [plan.marks, pinStates]);
  const [defectBusy, setDefectBusy] = useState(false);
  const [exporting, setExporting] = useState<{ kind: "png" | "pdf"; pct: number } | null>(null);
  // Rozdzielczość eksportu (Fala 0.2): PDF w DPI arkusza, raster i DXF względem podkładu; wybór na czas edytora.
  // Opcje ponad podkład tylko z plikiem źródła na urządzeniu — bez niego „300 DPI” byłoby powiększonym podkładem.
  const sharpExport = !!detail && (!plan.source || imageStore.has(plan.source.ref));
  const exportOptions = base instanceof ImageBitmap ? exportResolutions(project.image, base.width / project.image.w, plan.source, sharpExport) : [];
  const [exportResId, setExportResId] = useState<string | null>(null);
  const exportRes = exportOptions.find((o) => o.id === exportResId) ?? defaultResolution(exportOptions);
  /** Eksport arkusza (P5): podkład z nakładką jako PNG albo PDF — pobranie, w APK arkusz udostępniania. */
  const exportSheet = async (kind: "png" | "pdf") => {
    if (!(base instanceof ImageBitmap)) return;
    setExporting({ kind, pct: 0 });
    try {
      const [{ planPdf, planPng, exportName }, { downloadBlob }] = await Promise.all([import("@/lib/plans/planExport"), import("@/lib/downloadBlob")]);
      const input = {
        base, imageW: project.image.w, imageH: project.image.h,
        overlay: sectionRef.current?.querySelector<SVGGElement>("[data-testid='plan-overlay']") ?? null,
        scale: exportRes?.s, detail, onProgress: (done: number) => setExporting({ kind, pct: Math.round(done * 100) }),
      };
      const page = plan.source?.kind === "pdf" ? { w: plan.source.pageW, h: plan.source.pageH } : undefined;
      const blob = kind === "png" ? await planPng(input) : await planPdf(input, project.name, page);
      downloadBlob(blob, exportName(project.name, kind));
    } catch {
      toast.error("Nie udało się wyeksportować planu — za mało pamięci na urządzeniu. Wybierz mniejszą rozdzielczość.");
    } finally {
      setExporting(null);
    }
  };
  const saveMark = (m: PlanMark) => { stopPlansCapture(); savePlanEntity("a", pid, m); };
  const addDefect = async (m: PlanMark) => {
    setDefectBusy(true);
    try {
      const { defectFromPin } = await import("@/lib/plans/pinJournal");
      // Budowa planu usunięta: usterka bez budowy, a nie po cichu w bieżącej.
      const siteName = project.siteId ? siteDir.find((s) => s.id === project.siteId)?.name ?? "" : undefined;
      const entry = await defectFromPin(project, m, siteName);
      if (!entry) { toast.error("Nie udało się dodać usterki"); return; }
      saveMark({ ...m, entryId: entry.id });
      // PL2: bez wychodzenia z planu — osobę, termin i stan ustawia się w panelu pinezki, resztę po „Otwórz wpis”.
      if (siteName === "") toast.warning("Dodano usterkę bez budowy", { description: "Budowa tego planu jest usunięta — wybierz inną we wpisie." });
      else toast.success("Dodano usterkę do Dziennika");
    } finally {
      setDefectBusy(false);
    }
  };
  const shownFromUrl = useRef(false);
  useEffect(() => {
    if (shownFromUrl.current || !markFromUrl || status !== "ready") return;
    const m = plan.marks.find((x) => x.id === markFromUrl);
    if (!m) return;
    // Klatka później: płótno dopasowuje widok po pierwszym pomiarze okna.
    const frame = requestAnimationFrame(() => {
      shownFromUrl.current = true;
      const xs = m.pts.filter((_, i) => i % 2 === 0), ys = m.pts.filter((_, i) => i % 2 === 1);
      const x = Math.min(...xs), y = Math.min(...ys);
      canvas.current?.show([x - 40, y - 60, Math.max(...xs) - x + 80, Math.max(...ys) - y + 100]);
    });
    return () => cancelAnimationFrame(frame);
  }, [status, plan.marks, markFromUrl]);

  /** Celowanie palcem z lupą: naciśnięcie w trybie Pomiar zamiast przesuwania; puszczenie po ruchu stawia punkt. */
  const aiming = useRef<{ moved: boolean } | null>(null);
  /** Lupa: widok i rozmiar okna z chwili naciśnięcia (w trakcie celowania plan stoi). */
  const [lens, setLens] = useState<{ view: Viewport; size: { w: number; h: number } } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** Dotknięcie planu zapisuje wpisywane pole panelu (zapis po `blur`), zanim zmieni się zaznaczenie — inaczej wpis przepada. */
  const commitField = () => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement && el.closest("aside") && sectionRef.current?.contains(el)) el.blur();
  };
  const viewScale = () => canvas.current?.view().scale ?? 1;

  // Każda analiza ma własny stos „Cofnij”.
  useEffect(() => { clearPlansUndo(); }, [pid]);
  // Zaznaczenie znikniętej trasy/symbolu (np. „Cofnij” albo drugie urządzenie) czyszczone w renderze, nie w efekcie (react-hooks/set-state-in-effect).
  if (selectedId && !routes.some((r) => r.id === selectedId)) setSelectedId(null);
  if (selectedSymbolId && !plan.symbols.some((s) => s.id === selectedSymbolId)) setSelectedSymbolId(null);

  const shownRoutes = useMemo(
    () => (drag && selectedId ? routes.map((r) => (r.id === selectedId ? { ...r, pts: drag.pts } : r)) : routes),
    [routes, drag, selectedId],
  );
  const selected = routes.find((r) => r.id === selectedId) ?? null;
  const selectedSymbol = plan.symbols.find((s) => s.id === selectedSymbolId) ?? null;
  const shownSymbols = useMemo(
    () => (symDrag && selectedSymbolId ? plan.symbols.map((s) => (s.id === selectedSymbolId ? { ...s, x: symDrag.x, y: symDrag.y } : s)) : plan.symbols),
    [plan.symbols, symDrag, selectedSymbolId],
  );
  const vertexIndex = vertex && selected && vertex.routeId === selected.id && vertex.index < selected.pts.length / 2 ? vertex.index : null;
  const editPoints = (fn: (pts: number[], i: number) => { pts: number[]; index: number }) => {
    if (!selected || vertexIndex === null) return;
    const next = fn(selected.pts, vertexIndex);
    stopPlansCapture();
    savePlanEntity("r", pid, { ...selected, pts: next.pts, at: selected.at });
    setVertex({ routeId: selected.id, index: next.index });
  };

  const switchMode = (m: EditorMode) => {
    setMode(m);
    detect.setPicking(false);
    setSelectedSymbolId(null);
    // Wybór narzędzia wraca z zestawienia do panelu narzędzi.
    setShowSummary(false);
    setHighlight(null);
    route.reset();
    cal.reset();
    measure.reset();
    markTool.reset();
    if (m !== "select" && m !== "mark") setSelectedMarkId(null);
    if (m !== "select") setSelectedId(null);
  };

  const deleteRoute = (id: string) => removeWithUndo("r", pid, id, "Usunięto trasę");

  const onTap = (p: PlanPoint) => {
    if (aligning) { alignTap(p); return; }
    if (detect.picking) { detect.pickAt(p); return; }
    if (mode === "route") { route.addPoint(p); return; }
    if (mode === "calibrate") { cal.tap(p); return; }
    if (mode === "symbol") { sym.place(p); return; }
    if (mode === "measure") { aiming.current = null; setLens(null); measure.add(p, viewScale()); return; }
    const scale = canvas.current?.view().scale ?? 1;
    if (mode === "mark") {
      // Stuknięcie w istniejący znacznik go zaznacza; w puste miejsce — stawia nowy.
      const hitMark = markTool.pending.length === 0 && showMarks ? pickMark(marksShown.filter((m) => m.type !== "measure"), p, HIT_MARK_PX / scale) : null;
      if (hitMark) { setSelectedMarkId(hitMark); return; }
      setSelectedMarkId(null);
      markTool.tap(p);
      return;
    }
    const hitMark = showMarks ? pickMark(marksShown, p, HIT_MARK_PX / scale) : null;
    setSelectedMarkId(hitMark);
    if (hitMark) { setSelectedSymbolId(null); setSelectedId(null); return; }
    const hit = pickSymbol(plan.symbols, p, HIT_SYMBOL_PX / scale);
    setSelectedSymbolId(hit);
    setSelectedId(hit ? null : pickRoute(routes, p, HIT_ROUTE_PX / scale));
  };

  const onPressStart = (p: PlanPoint, scale: number, pointerType: string) => {
    if (mode === "measure") {
      if (pointerType === "mouse") return false;
      aiming.current = { moved: false };
      const stage = stageRef.current;
      if (canvas.current && stage) setLens({ view: canvas.current.view(), size: { w: stage.clientWidth, h: stage.clientHeight } });
      measure.setAim(measure.resolve(p, scale));
      return true;
    }
    if (mode !== "select") return false;
    if (selectedSymbol && Math.hypot(selectedSymbol.x - p.x, selectedSymbol.y - p.y) <= HIT_SYMBOL_PX / scale) { setSymDrag({ x: selectedSymbol.x, y: selectedSymbol.y }); return true; }
    if (!selected) return false;
    const index = pickVertex(selected.pts, p, HIT_HANDLE_PX / scale);
    if (index < 0) return false;
    setVertex({ routeId: selected.id, index });
    setDrag({ index, pts: selected.pts.slice() });
    return true;
  };

  const onPressMove = (p: PlanPoint) => {
    if (aiming.current) { aiming.current.moved = true; measure.setAim(measure.resolve(p, viewScale())); return; }
    if (symDrag) { setSymDrag({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }); return; }
    setDrag((d) => {
      if (!d) return d;
      const pts = d.pts.slice();
      pts[d.index * 2] = Math.round(p.x * 10) / 10;
      pts[d.index * 2 + 1] = Math.round(p.y * 10) / 10;
      return { ...d, pts };
    });
  };

  const onPressEnd = () => {
    if (aiming.current) {
      // Bez ruchu punkt stawia `onTap` (stuknięcie); po ruchu — tutaj, w miejscu celownika.
      if (aiming.current.moved && measure.aim) { measure.add(measure.aim, viewScale()); aiming.current = null; }
      setLens(null);
      measure.setAim(null);
      return;
    }
    if (symDrag) {
      if (selectedSymbol && (symDrag.x !== selectedSymbol.x || symDrag.y !== selectedSymbol.y)) {
        stopPlansCapture();
        savePlanEntity("s", pid, { ...selectedSymbol, x: symDrag.x, y: symDrag.y });
      }
      setSymDrag(null);
      return;
    }
    setDrag((d) => {
      if (d && selected) {
        stopPlansCapture();
        savePlanEntity("r", pid, { ...selected, pts: d.pts, at: selected.at });
      }
      return null;
    });
  };

  const onKeyAction = (key: string, center: PlanPoint) => {
    if (key === "Escape") { if (mode !== "select" || selectedId) { switchMode("select"); setSelectedId(null); return true; } return false; }
    if (mode === "route") return route.onKey(key, center);
    if (mode === "symbol" && key === " ") { sym.place(center); return true; }
    if (mode === "calibrate" && key === " ") { cal.tap(center); return true; }
    if (mode === "measure") return measure.onKey(key, center, viewScale());
    if (mode === "select" && selectedSymbolId && (key === "Delete" || key === "Backspace")) { sym.remove(selectedSymbolId); return true; }
    if (mode === "select" && selectedId && (key === "Delete" || key === "Backspace")) { deleteRoute(selectedId); return true; }
    return false;
  };

  // Skrót z klawiatury (nasłuch na `window`, podpięty raz) zawsze woła bieżące `switchMode`.
  useEffect(() => { switchModeRef.current = switchMode; });
  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y i litery narzędzi — poza polami tekstowymi (tam działa cofanie przeglądarki).
  useEffect(() => {
    let lastG = -Infinity;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable='true']"))) return;
      const k = e.key.toLowerCase();
      // Pojedyncze litery wybierają narzędzie: V zaznacz, R trasa, S symbol, K skala (jak w programach CAD).
      // Litera tuż po „g” to skrót przejścia („g r”, „g s”) — obsługuje go powłoka, narzędzie się nie zmienia.
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const afterG = e.timeStamp - lastG < GO_CHORD_WINDOW_MS;
        lastG = k === "g" ? e.timeStamp : -Infinity;
        const m = MODE_KEYS[k];
        if (m && !e.repeat && !afterG) { e.preventDefault(); switchModeRef.current(m); }
        return;
      }
      if (e.altKey) return;
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undoPlans(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redoPlans(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  const hint = detect.picking ? `Stuknij linię ${trades[0] === "elektryk" ? "przewodu" : "rury"}, żeby pobrać jej kolor` : mode === "symbol" ? "Stuknij miejsce symbolu" : mode === "route" ? `Stuknij kolejne punkty ${isElectricSystem(route.system) ? "przewodu" : "rury"}` : mode === "calibrate" ? "Stuknij dwa końce znanego wymiaru" : mode === "measure" ? "Stuknij punkty pomiaru — przyciągają się do rysunku" : mode === "mark" ? "Stuknij miejsce znacznika albo istniejący znacznik" : "Stuknij trasę, żeby ją zaznaczyć";

  return (
    // Na telefonie `fixed inset-0`: płótno nie dzieli ekranu z główką kartki, paskiem u góry i dolnym paskiem.
    <section ref={sectionRef} data-tab-still aria-label={`Analiza: ${project.name}`} className="flex flex-col overflow-hidden bg-card max-sm:fixed max-sm:inset-0 max-sm:z-overlay max-sm:pt-[env(safe-area-inset-top)] max-sm:pb-[env(safe-area-inset-bottom)] sm:h-[calc(100dvh-7rem)] sm:min-h-112 sm:rounded-card sm:border sm:border-border/60" data-testid="plan-editor">
      <div className="flex flex-wrap items-center gap-1 border-b border-border/60 px-1.5 py-1">
        <Button type="button" onClick={onBack} variant="ghost" className={toolAction} aria-label="Analizy: wróć do listy">
          <ArrowLeft className="size-4" aria-hidden /><span className="hidden sm:inline">Analizy</span>
        </Button>
        {renaming ? (
          <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); setRenaming(false); }}>
            <Input
              autoFocus defaultValue={project.name} maxLength={PLAN_NAME_MAX} aria-label="Nazwa analizy"
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== project.name) renamePlan(pid, v); setRenaming(false); }}
              onKeyDown={(e) => { if (e.key === "Escape") { e.currentTarget.value = project.name; setRenaming(false); } }}
              className="h-11 px-2 font-display md:text-base"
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
        {/* Na telefonie ten przycisk stoi w rogu planu (obok papieru) — w pasku zabrałby miejsce na nazwę analizy. */}
        <MarksToggle on={showMarks} onToggle={() => setShowMarks((v) => !v)} variant="ghost" className={cn(toolAction, "hidden sm:inline-flex")} />
        <Button type="button" onClick={() => canvas.current?.fit()} variant="ghost" className={toolAction} aria-label="Dopasuj do ekranu" title="Dopasuj do ekranu (0)">
          <ScanSearch className="size-4" aria-hidden />
        </Button>
        {/* Na telefonie ten przycisk stoi w rogu planu — w pasku zabrałby miejsce na nazwę analizy. */}
        <InvertButton on={invert} onToggle={toggleInvert} variant="ghost" className={cn(toolAction, "hidden sm:inline-flex")} />
      </div>

      {/* Narzędzia: przełącznik „jedna z kilku” (W-1) — na 390 px cztery pozycje i „Zestawienie” mieszczą się w jednym
          wierszu (ikona nad krótką etykietą). Wypełniony kolor zostaje dla głównej akcji panelu. */}
      <div className="flex items-stretch gap-1.5 border-b border-border/60 px-1.5 py-1.5">
        {/* Przy zestawieniu żadne narzędzie nie jest wybrane, inaczej stuknięcie ostatniego nie wracało do jego panelu. */}
        <Segmented label="Narzędzie" options={MODES} value={showSummary ? null : mode} onChange={switchMode} className="min-w-0 flex-1 sm:max-w-md" />
        <Button type="button" variant="ghost" aria-pressed={showSummary} onClick={() => { setShowSummary((v) => !v); setHighlight(null); }}
          className={cn("h-auto shrink-0 flex-col gap-1 rounded-field border border-transparent px-2 py-2.5 text-xs font-semibold text-muted-foreground sm:ml-auto",
            showSummary && "border-primary/40 bg-card text-primary-ink shadow-elevation-1")}>
          <ClipboardList className="size-4" aria-hidden /><span className="max-sm:sr-only">Zestawienie</span>
        </Button>
      </div>
      <p className="truncate border-b border-border/60 px-3 py-1.5 ui-hint" aria-live="polite" data-testid="plan-hint">
        {hint}<span className="max-sm:hidden"> · klawisze V R S K M O</span>
      </p>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div ref={stageRef} onPointerDownCapture={commitField} className="relative min-h-0 flex-1">
          {/* Lupa zamontowana przez cały tryb Pomiaru — jej pamięć kafli przeżywa kolejne celowania. */}
          {mode === "measure" && base instanceof ImageBitmap && (
            <Magnifier base={base} imageW={project.image.w} imageH={project.image.h} lens={lens} at={lens ? measure.aim : null} invert={invert} detail={detail} />
          )}
          {rotateHint && (
            <p className="absolute inset-x-2 top-2 z-raised flex items-center gap-2 rounded-card border border-border/60 bg-card/95 px-3 py-2 text-xs shadow-elevation-2 sm:hidden" role="status">
              <RotateCw className="size-4 shrink-0 text-primary-ink" aria-hidden />
              <span className="min-w-0 flex-1">Plan jest poziomy — obróć telefon, będzie większy.</span>
              <Button type="button" onClick={() => { dismissRotateHint(); setRotateHint(false); }} variant="ghost" className={cn(toolAction, "h-8 min-w-8 px-1")} aria-label="Zamknij podpowiedź">
                <X className="size-4" aria-hidden />
              </Button>
            </p>
          )}
          <InvertButton on={invert} onToggle={toggleInvert} variant="outline" className="absolute bottom-2 right-2 z-raised size-11 bg-card/95 shadow-elevation-1 sm:hidden" />
          <MarksToggle on={showMarks} onToggle={() => setShowMarks((v) => !v)} variant="outline" className="absolute bottom-2 right-15 z-raised size-11 bg-card/95 shadow-elevation-1 sm:hidden" />
          <PlanCanvas
            ref={canvas}
            status={status}
            background={(view, size) => base instanceof ImageBitmap && (
              <>
                <PlanBackground base={base} width={project.image.w} height={project.image.h} view={view} size={size} invert={invert} detail={detail} />
                {other && (
                  <CompareLayer mode={shownMode} other={otherBase instanceof ImageBitmap ? otherBase : null} otherImageW={other.project.image.w} m={compareM}
                    diff={rasterDiff?.key === rasterKey ? rasterDiff.bmp : null} imageW={project.image.w} imageH={project.image.h} view={view} size={size} pos={curtain} invert={invert} />
                )}
              </>
            )}
            doubleTapZoom={mode === "select" && !detect.picking}
            width={project.image.w}
            height={project.image.h}
            onTap={onTap}
            onHover={mode === "route" && route.draft.length >= 2 ? route.setHover : mode === "measure" ? (p) => measure.setAim(p ? measure.resolve(p, viewScale()) : null) : undefined}
            onPressStart={onPressStart}
            onPressMove={onPressMove}
            onPressEnd={onPressEnd}
            onKeyAction={onKeyAction}
            crosshair={mode !== "select"}
            cursor={detect.picking ? "copy" : mode === "select" ? "default" : "crosshair"}
            label={`Plan ${project.name}. ${hint}. Przesuwaj palcem albo strzałkami, przybliżaj dwoma palcami, podwójnym stuknięciem, kółkiem albo klawiszami plus i minus, zero dopasowuje do ekranu.`}
          >
            {(scale) => (
              <PlanOverlay
                scale={scale} routes={shownRoutes} mpp={mpp} selectedId={selectedId}
                draft={mode === "route" ? route.draft : null} hover={route.hover} draftSystem={route.system}
                calibration={mode === "route" ? null : calibration} calDraft={mode === "calibrate" ? cal.points : []} showHandles={mode === "select"}
                texts={plan.texts} proposals={ocr.proposals} focusId={focusId}
                routeProposals={detect.proposals} proposalColor={detect.color}
                symbols={shownSymbols} selectedSymbolId={selectedSymbolId} fittings={sym.fittings} highlightIds={highlight?.ids ?? null}
                hits={query.trim() ? hits : undefined} hitId={hitId}
                marks={marksShown} measureDraft={mode === "measure" ? { shape: measure.shape, pts: measure.pts } : null} aim={mode === "measure" ? measure.aim : null}
                diff={vectorDiff}
                pinStates={pinStates} showMarks={showMarks} selectedMarkId={selectedMarkId} markDraft={mode === "mark" ? { type: markTool.kind, pts: markTool.pending } : null}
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
            <DraftSection draft={route.draft} mpp={mpp} system={route.system} onSystem={route.setSystem} cable={route.cable} onCable={route.setCable} snap={route.snap} onSnap={route.setSnap}
              onUndoPoint={route.undoPoint} onFinish={route.finish} onCancel={() => switchMode("select")} />
          )}
          {mode === "mark" && (
            <MarkSection kind={markTool.kind} onKind={markTool.setKind} color={markTool.color} onColor={markTool.setColor} pendingPoints={markTool.pending.length / 2}
              text={markTool.text} onText={markTool.setText} onSaveText={markTool.saveText} onCancel={markTool.reset} />
          )}
          {(mode === "select" || mode === "mark") && selectedMark && (
            <MarkEditSection key={selectedMark.id} mark={selectedMark} entries={siteEntries} linked={linkedEntry} busy={defectBusy}
              onChange={saveMark} onDelete={() => { removeWithUndo("a", pid, selectedMark.id, "Usunięto znacznik"); setSelectedMarkId(null); }}
              onDefect={() => void addDefect(selectedMark)} onOpenEntry={openJournalEdit} />
          )}
          {(mode === "select" || mode === "mark") && fixedPins > 0 && (
            <label className="flex items-center gap-2 text-sm coarse:min-h-11">
              <Checkbox checked={hideFixed} onCheckedChange={(v) => setHideFixed(v === true)} />Ukryj naprawione usterki ({fixedPins})
            </label>
          )}
          {mode === "measure" && (
            <MeasureSection shape={measure.shape} onShape={measure.setShape} points={measure.pts.length / 2} result={measure.result} ready={measure.ready} mpp={mpp}
              snapOn={measure.snapOn} onSnap={measure.setSnapOn} onUndoPoint={measure.undoPoint} onSave={measure.save} onClear={measure.reset}
              saved={plan.marks.filter((m) => m.type === "measure")} onRemove={(id) => removeWithUndo("a", pid, id, "Usunięto pomiar")} />
          )}
          {mode !== "route" && (
            <ScaleSection mode={mode} calibration={calibration} calDraft={cal.points} mpp={mpp}
              onStart={() => switchMode("calibrate")} onSave={cal.save} onCancel={() => switchMode("select")} onClear={cal.clear}
              drawingScale={drawingCal && !drawingUsed ? drawingScale : null} onUseDrawingScale={useDrawingScale} />
          )}
          {mode === "select" && (
            <CompareSection plan={plan} plans={plans} onOpen={(id) => onOpenPlan?.(id)} onNewVersion={() => onNewVersion?.()}
              otherId={other ? other.project.id : null} onOther={(id) => { setOtherId(id); setAligning(null); }} mode={compareMode} onMode={setCompareMode}
              pos={curtain} onPos={setCurtain} aligning={aligning ? aligning.length : null} onAlign={(on) => setAligning(on ? [] : null)}
              onResetAlign={() => { stopPlansCapture(); setPlanAlign(pid, null); }} diffInfo={diffInfo} />
          )}
          {mode === "select" && dxf && plan.source?.kind === "dxf" && (
            <DrawingToolsSection pid={pid} dxf={dxf} source={plan.source} imageW={project.image.w} routes={routes} symbols={plan.symbols}
              texts={planText.state === "ready" ? planText.items : NO_TEXT} blockMap={plan.blocks} />
          )}
          {mode === "select" && dxfLayers && dxfLayers.length > 0 && (
            <LayersSection layers={dxfLayers} hidden={plan.layers} onHidden={(names) => { stopPlansCapture(); setPlanLayers(pid, names); }} />
          )}
          {mode === "select" && (
            <SearchSection query={query} onQuery={(q) => { setQuery(q); setHitId(null); }} hits={hits} hitId={hitId} onHit={showHit}
              searchable={pdfItems.length > 0 || plan.texts.length > 0} loading={planText.state === "loading"}
              ocrBusy={ocr.run.state === "running"} onOcr={() => void ocr.start()} />
          )}
          {mode === "symbol" && <SymbolPlaceSection type={sym.type} onType={sym.setType} system={sym.system} onSystem={sym.setSystem} />}
          {mode === "select" && selectedSymbol && (
            <SymbolSection symbol={selectedSymbol} onChange={(s) => { stopPlansCapture(); savePlanEntity("s", pid, s); }} onDelete={() => sym.remove(selectedSymbol.id)} />
          )}
          {mode === "select" && selected && (
            <RouteSection route={selected} mpp={mpp} onChange={(r) => { stopPlansCapture(); savePlanEntity("r", pid, r); }} onDelete={() => deleteRoute(selected.id)}
              suggestions={suggestions} onFocusText={setFocusId}
              vertex={vertexIndex} onInsertPoint={() => editPoints(insertPoint)} onDeletePoint={() => editPoints((pts, i) => ({ pts: deletePoint(pts, i), index: Math.max(0, i - 1) }))} />
          )}
          {mode === "select" && (
            <DetectSection picking={detect.picking} onPick={detect.setPicking} color={detect.color} tolerance={detect.tolerance} onTolerance={detect.setTolerance}
              system={detect.system} onSystem={detect.setSystem} run={detect.run} proposals={detect.proposals} mpp={mpp} focusId={focusId} onFocus={setFocusId}
              onDetect={() => void detect.start()} onCancel={detect.cancel} onAdd={(p) => detect.add([p])} onReject={detect.reject}
              onAddAll={() => detect.add(detect.proposals)} />
          )}
          {mode === "select" && (
            <OcrSection run={ocr.run} engineCached={ocr.engineCached} primary={mpp !== null} proposals={ocr.proposals} texts={plan.texts} focusId={focusId} onFocus={setFocusId}
              onRun={() => void ocr.start()} onCancel={ocr.cancel} onEdit={ocr.edit}
              onAccept={ocr.accept} onReject={ocr.reject} onAcceptSure={ocr.acceptSure} onRemoveText={ocr.removeText} />
          )}
          {(mode === "select" || mode === "symbol") && (
            <FittingsSection proposals={sym.fittings} symbols={plan.symbols} routesCount={routes.filter((r) => !isElectricSystem(r.system)).length} selectedId={selectedSymbolId} focusId={focusId} onFocus={setFocusId}
              onPropose={() => sym.propose(routes, plan.symbols, Math.max(6, HIT_SYMBOL_PX / (canvas.current?.view().scale ?? 1)))}
              onAdd={(f) => sym.addFittings([f])} onReject={sym.rejectFitting} onAddAll={() => sym.addFittings(sym.fittings)} onSelect={(id) => { if (mode !== "select") switchMode("select"); setSelectedId(null); setSelectedSymbolId(id); }} />
          )}
          {mode === "select" && <RoutesList routes={routes} mpp={mpp} selectedId={selectedId} onSelect={setSelectedId} />}
          {mode === "select" && (
            <section className="space-y-2 px-3 py-3" aria-label="Eksport planu" data-testid="plan-export">
              <h3 className="title-card">Eksport</h3>
              <p className="ui-hint">Cały arkusz z trasami, symbolami, pomiarami i widocznymi znacznikami.</p>
              {exportOptions.length > 1 && exportRes && (
                <Segmented label="Rozdzielczość eksportu" options={exportOptions.map((o) => ({ value: o.id, label: o.label }))} value={exportRes.id} onChange={setExportResId} disabled={!!exporting} />
              )}
              {exportRes && (
                <p className="font-mono text-xs tabular-nums text-muted-foreground" data-testid="plan-export-size">
                  {exportRes.w} × {exportRes.h} px{exportRes.dpi ? ` · ${exportRes.dpi} DPI` : ""}{exportRes.capped ? " · największy, jaki zmieści się w pamięci" : ""}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {(["png", "pdf"] as const).map((kind) => (
                  <Button key={kind} type="button" variant="outline" disabled={!!exporting || status !== "ready"} onClick={() => void exportSheet(kind)}
                    aria-busy={exporting?.kind === kind || undefined} className="pressable gap-1.5 coarse:h-11">
                    <Download className="size-4" aria-hidden />{kind.toUpperCase()}
                  </Button>
                ))}
              </div>
              {/* `Progress` przesuwa wskaźnik transformacją — animowanie `width` jest zabronione (`ruch.md`). */}
              {exporting && <Progress value={exporting.pct} aria-label={`Eksport ${exporting.kind.toUpperCase()}`} className="h-1.5 bg-muted" data-testid="plan-export-progress" />}
            </section>
          )}
          </>}
        </aside>
      </div>
    </section>
  );
}

const NO_TEXT: readonly never[] = [];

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

/**
 * Ciemny / jasny papier (P2): preferencja widoku tego urządzenia, wspólna dla analiz — zrzut z FastView ma czarne tło,
 * wydruk białe. W rejestrze kluczy (`storage/keys.ts`): zły zapis daje `false` i wpis w diagnostyce. Poza kopią.
 */
const INVERT_KEY = defineKey<boolean>({ key: POWLOKA.plansInvert, parse: (r) => (r === "1" ? true : r === "0" ? false : null), serialize: (v) => (v ? "1" : "0"), fallback: false });

/** „Odwróć jasność planu” — w pasku na komputerze, w rogu planu na telefonie. */
function InvertButton({ on, onToggle, variant, className }: { on: boolean; onToggle: () => void; variant: "ghost" | "outline"; className: string }) {
  return (
    <Button type="button" onClick={onToggle} aria-pressed={on} variant={variant} size={variant === "outline" ? "icon" : undefined}
      className={cn(className, on && "text-primary-ink")} aria-label="Odwróć jasność planu" title="Ciemny / jasny papier">
      <Contrast className="size-4" aria-hidden />
    </Button>
  );
}

/** „Pokaż znaczniki” (P5) — w pasku na komputerze, w rogu planu na telefonie. */
function MarksToggle({ on, onToggle, variant, className }: { on: boolean; onToggle: () => void; variant: "ghost" | "outline"; className: string }) {
  return (
    <Button type="button" onClick={onToggle} aria-pressed={on} variant={variant} size={variant === "outline" ? "icon" : undefined}
      className={className} aria-label="Pokaż znaczniki" title="Pokaż znaczniki">
      {on ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
    </Button>
  );
}
