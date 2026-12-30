import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDayClock } from "@/lib/dayClock";
import { addMonths, format, isSameMonth, startOfMonth } from "date-fns";
import { pl } from "date-fns/locale";
import { CalendarRange, ChevronDown, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { MonthNav } from "@/components/ui/month-nav";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { toast } from "sonner";
import { dayKey, expandOccurrences, groupByDay, type Occurrence } from "@/lib/reminderOccurrences";
import type { Note } from "@/hooks/useNotes";
import { addDaysToKey, parseDayKey, startOfWeekKey, weekRangeLabel } from "@/lib/week";
import { buildSiteTimesheetCsv } from "@/lib/study/siteTimesheet";
import { getStudy } from "@/lib/study/store";
import { DEFAULT_SHIFT_TYPES, hourlyRateIn, nightRateFor, activeScheduleId, addDefaultShiftTypes, icsScope, applyPatternToStore, copyMonth, copyRange, defaultPatternStart, useScheduleData, useSchedules, monthSummaryToDate, shortRests, patternOverlapInStore, redoShifts, undoShifts, useShiftUndoState, buildShiftsIcs, buildTimesheetCsv, cancelledShiftDays, copyWeekToNext, dayOfEntryKey, exportableShiftDays, exportedAfter, monthSummary, planWeekCopy, rawDays, restoreDays, secondShiftKey, shiftStore, subscribeShiftDay, takeShiftDay, useShifts, useShiftsReady, type DayEntry, type ShiftHours, type ShiftType, type WeekCopyPlan, isWorkType } from "@/lib/shifts";
import { download } from "@/lib/downloadBlob";
import { IS_TOUCH, TAP, modShortcut } from "@/lib/platform";
import { createPersistedStore } from "@/lib/persistedStore";
import { dniPl, pluralPl } from "@/lib/plural";
import { toastWithUndo } from "@/lib/undoToast";
import { NowCard } from "./NowCard";
import { subscribeShiftAction, takeShiftAction } from "@/lib/shifts/shiftActions";
import type { ImageTheme } from "@/lib/shifts/monthImageDraw";
import { absenceEstimate } from "@/lib/shifts/absenceEstimate";
import { isoWeek } from "@/lib/periodNote";
import { haptic } from "@/lib/haptics";
import { setCycleWave } from "@/lib/shifts/cycleWave";
import { timeOffBalance } from "@/lib/shifts/timeOff";
import { BrushBar, type Brush } from "./BrushBar";
import { TransferChooser } from "./TransferChooser";
import { ShiftExportMenu, ShiftExportToolbar } from "./ShiftExportControls";
import { ShiftPrintList } from "./ShiftPrintList";
import { PrintRoot } from "@/components/study/PrintRoot";
import { NoShiftTypes } from "./NoShiftTypes";
import { shortDate, useShiftPaint } from "./useShiftPaint";
import { TOOLBAR_BTN } from "./shiftControlStyles";
import { BrushHours } from "./BrushHours";
import { ShiftMonthGrid } from "./ShiftMonthGrid";
import { ShiftWeekView } from "./ShiftWeekView";
import { ShiftDnd } from "./ShiftDnd";
import { useShiftTransfer } from "./useShiftTransfer";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { ShiftSummary } from "./ShiftSummary";
import { ScheduleSwitcher } from "./ScheduleSwitcher";
import { PageActions } from "@/components/PageActions";
import { ShiftSettingsDialog } from "./ShiftSettingsDialog";
import { ShiftTypeDialog } from "./ShiftTypeDialog";
import { DayDialog } from "./DayDialog";
import { PatternDialog } from "./PatternDialog";
import { ShiftsHint } from "@/components/guide/ShiftsHint";
import { WeekTemplateDialog } from "./WeekTemplateDialog";
import { cyclePatterns, sundaysWithoutBreak, yearOvertimeWarning, weekTemplates, weekTemplateSteps } from "@/lib/shifts";
import { RangeCopyDialog } from "./RangeCopyDialog";
import { EmptyShifts } from "./EmptyShifts";
import { GRAFIK } from "@/lib/storage/names";

/** Pędzel „Szczegóły”; stały obiekt, żeby siatka (`memo`) nie przerysowywała się bez potrzeby. */
const INSPECT: Brush = { kind: "inspect" };

/** Co zrobi stuknięcie w dzień — widoczne pod paskiem i czytane przy siatce. */
function brushHint(brush: Brush, typesById: Map<string, ShiftType>, hours: ShiftHours | null): string {
  if (brush.kind === "inspect") return `${TAP} dzień, żeby zobaczyć i edytować szczegóły.`;
  if (brush.kind === "erase") return `${TAP} dzień, żeby go wyczyścić.`;
  const name = typesById.get(brush.id)?.name ?? "zmianę";
  return `${TAP} dzień, żeby nanieść: ${name}${hours ? ` ${hours.start}–${hours.end}` : ""}. Ponownie — zdejmuje.`;
}

const exportedStoreFor = (key: string) => createPersistedStore<string[]>(key, [], {
  merge: (defaults, stored) => (Array.isArray(stored) ? stored.filter((k): k is string => typeof k === "string") : defaults),
});


/** Wybór po upuszczeniu zmiany: przenieś, skopiuj albo zamień miejscami z zajętym dniem. */

type ShiftsLayout = "month" | "week";

/** Który widok Grafiku — miesiąc czy tydzień — pamiętany między wizytami. */
const layoutStore = createPersistedStore<ShiftsLayout>(GRAFIK.layout, "month", {
  merge: (defaults, stored) => (stored === "week" || stored === "month" ? stored : defaults),
});

const NO_REMINDERS = new Map<string, Occurrence[]>();



/**
 * Grafik zmian. Widok tylko składa części: stan Grafiku żyje w
 * `lib/shifts/store`, obliczenia w czystych funkcjach `lib/shifts/*`,
 * a tutaj zostaje to, co lokalne dla ekranu — miesiąc, pędzel i otwarte okna.
 */
const MOVE_HINT_KEY = GRAFIK.moveHint;

/** Przycisk paska narzędzi Grafiku (wspólny wygląd, wysokość h-10 — §audyt 5). */

export function ShiftsView({ notes = [] }: { notes?: Note[] }) {
  // Do wczytania dokumentu nic — pusty grafik mignąłby i ustawił zły pędzel startowy.
  return useShiftsReady() ? <ShiftsScreen notes={notes} /> : null;
}

function ShiftsScreen({ notes }: { notes: Note[] }) {
  const data = useShifts();
  const layout = layoutStore.use();
  // `thisWeek` i „Dziś” liczone przy renderze — zegar dnia przerysowuje po północy.
  const dayTick = useDayClock();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [weekStart, setWeekStart] = useState(() => startOfWeekKey(dayKey(new Date())));
  // Dni z odpoczynkiem krótszym niż 11 h — znacznik ⚠ w siatce, lista w rachunku.
  const shortRestDays = useMemo(() => new Set(shortRests(data).map((r) => r.dayKey)), [data]);
  const undoState = useShiftUndoState();
  const canUndo = (undoState & 1) !== 0;
  const canRedo = (undoState & 2) !== 0;
  const [asking, setAsking] = useState<{ from: string; to: string } | null>(null);
  const [confirmCopy, setConfirmCopy] = useState<WeekCopyPlan | null>(null);
  const [chosenBrush, setBrush] = useState<Brush>(() => (data.types[0] ? { kind: "type", id: data.types[0].id } : INSPECT));
  const typesById = useMemo(() => new Map(data.types.map((t) => [t.id, t])), [data.types]);
  // Każdy grafik ma własne rodzaje zmian: wybrany w jednym może nie istnieć w drugim. Wtedy działa podgląd,
  // a wybór zostaje na powrót do poprzedniego grafiku.
  const brush = chosenBrush.kind === "type" && !typesById.has(chosenBrush.id) ? INSPECT : chosenBrush;
  const brushType = brush.kind === "type" ? typesById.get(brush.id) : undefined;
  // Podpowiedź o przeciąganiu zmian zajmowała miejsce nad siatką przy każdym wejściu — raz wystarczy.
  const [moveHintSeen, setMoveHintSeen] = useState(() => { try { return localStorage.getItem(MOVE_HINT_KEY) === "1"; } catch { return false; } });
  const dismissMoveHint = () => { setMoveHintSeen(true); try { localStorage.setItem(MOVE_HINT_KEY, "1"); } catch { /* bez pamięci — tylko na tę sesję */ } };
  // Własne godziny pędzla — przypięte do rodzaju, więc zmiana pędzla je odpina.
  const [brushHours, setBrushHours] = useState<{ typeId: string; hours: ShiftHours } | null>(null);
  const activeHours = brush.kind === "type" && brushHours?.typeId === brush.id ? brushHours.hours : null;
  // Komunikat dla czytnika ekranu: stuknięcie pędzlem zmienia wpis bez żadnego dymka.
  const [announce, setAnnounce] = useState("");
  const [editingType, setEditingType] = useState<ShiftType | "new" | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [patternOpen, setPatternOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [imageTheme, setImageTheme] = useState<ImageTheme>("light");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  // Wąski telefon (U2): przełącznik i Cofnij/Ponów w rzędzie akcji pod tytułem działu, żeby tytuł miesiąca i nazwa
  // grafiku mieściły się w całości. Hook, nie `sm:hidden` (ukryty wrapper w gniazdku zostawiłby odstęp); próg to
  // dokładnie `sm` z Tailwinda (40rem, nie 640 px — inaczej przy powiększonym kroju JS i klasy `sm:` by się rozjechały).
  const mobile = useMediaQuery("(width < 40rem)");
  const viewToggle = (
    // Przełącznik segmentowy (nowy plan 2.2) — ten sam co w Terminach i Kalendarzu.
    <ToggleGroup aria-label="Widok Grafiku" value={layout} onValueChange={(v) => setLayout(v as typeof layout)}>
      <ToggleGroupItem value="month" className="px-2.5 sm:px-3.5">Miesiąc</ToggleGroupItem>
      <ToggleGroupItem value="week" className="px-2.5 sm:px-3.5">Tydzień</ToggleGroupItem>
    </ToggleGroup>
  );
  const schedules = useSchedules();
  const activeScheduleName = schedules.find((s) => s.id === activeScheduleId())?.name ?? "Główny";
  // Nakładka: tylko do odczytu, z innego grafiku niż aktywny (4.1).
  const [overlayId, setOverlayId] = useState<string | null>(null);
  const effectiveOverlay = overlayId && overlayId !== activeScheduleId() ? overlayId : null;
  const overlayScheduleName = schedules.find((s) => s.id === effectiveOverlay)?.name ?? "";
  // Nakładka słucha własnego dokumentu (G0.1): zmiana w drugim grafiku odświeża widok bez przełączania.
  const overlayData = useScheduleData(effectiveOverlay);
  const overlayGrid = useMemo(() => (overlayData ? { days: overlayData.days, second: overlayData.second, typesById: new Map(overlayData.types.map((t) => [t.id, t])) } : null), [overlayData]);

  function copyRangeAction(from: string, to: string, target: string) {
    const done = copyRange(from, to, target, dayKey(new Date()));
    if (!done) { toast("W tym zakresie nie ma zmian do skopiowania"); return; }
    toastWithUndo(`Skopiowano ${done.copied} ${pluralPl(done.copied, ["zmianę", "zmiany", "zmian"])} na ${shortDate(target)}`, () => restoreDays(done.before), {
      description: done.overwritten ? `Zastąpiono ${done.overwritten} ${pluralPl(done.overwritten, ["wpis", "wpisy", "wpisów"])}` : undefined,
    });
  }

  // „Pokaż dzień” z palety poleceń: miesiąc tego dnia i jego okno. Prośba mogła
  // przyjść przed załadowaniem widoku, więc odbieramy ją też przy montowaniu.
  useEffect(() => {
    const take = () => {
      const key = takeShiftDay();
      if (!key) return;
      const [y, m] = key.split("-").map(Number);
      setMonth(new Date(y, m - 1, 1));
      setWeekStart(startOfWeekKey(key));
      setOpenDay(key);
    };
    take();
    return subscribeShiftDay(take);
  }, []);

  // Polecenia „Grafik zmian” z palety: dodaj zmianę dziś, nałóż cykl, obraz miesiąca.
  // Ref, nie zależność efektu: prośba zawsze woła eksport z aktualnego renderu, a subskrypcja nie odnawia się co render.
  const exportImageRef = useRef(exportImage);
  exportImageRef.current = exportImage;
  useEffect(() => {
    const take = () => {
      const action = takeShiftAction();
      if (action === "addToday") {
        const today = new Date();
        setMonth(startOfMonth(today));
        setWeekStart(startOfWeekKey(dayKey(today)));
        setOpenDay(dayKey(today));
      } else if (action === "pattern") {
        setPatternOpen(true);
      } else if (action === "image") {
        void exportImageRef.current();
      }
    };
    take();
    return subscribeShiftAction(take);
  }, []);

  const isWeek = layout === "week";
  const undoGroup = (
    <div className="flex shrink-0 gap-1 sm:gap-2" role="group" aria-label="Cofnij i ponów zmiany w Grafiku">
      <Button variant="toolbar" size="icon-lg" onClick={() => undoShifts()} disabled={!canUndo} aria-label="Cofnij zmianę w Grafiku">
        <Undo2 aria-hidden />
      </Button>
      <Button variant="toolbar" size="icon-lg" onClick={() => redoShifts()} disabled={!canRedo} aria-label="Ponów zmianę w Grafiku">
        <Redo2 aria-hidden />
      </Button>
    </div>
  );
  // W tygodniu podsumowanie dotyczy miesiąca, w którym tydzień leży głównie (czwartek).
  const shownMonth = useMemo(() => (isWeek ? startOfMonth(parseDayKey(addDaysToKey(weekStart, 3))) : month), [isWeek, weekStart, month]);
  // Dni wolne w obu grafikach w oglądanym miesiącu.
  const commonFree = useMemo(() => {
    if (!overlayData) return null;
    const y = shownMonth.getFullYear();
    const m = shownMonth.getMonth();
    let n = 0;
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
      const key = dayKey(new Date(y, m, d));
      if (!data.days[key] && !overlayData.days[key]) n++;
    }
    return n;
  }, [overlayData, data, shownMonth]);
  const summary = useMemo(() => monthSummary(data, shownMonth.getFullYear(), shownMonth.getMonth()), [data, shownMonth]);
  const sundays = useMemo(() => sundaysWithoutBreak(data, shownMonth.getFullYear(), shownMonth.getMonth()), [data, shownMonth]);
  const yearOvertime = useMemo(() => yearOvertimeWarning(data, shownMonth.getFullYear(), shownMonth.getMonth()), [data, shownMonth]);
  // „Do dziś” tylko w bieżącym miesiącu; w innych nie ma czego porównywać. `dayTick` zmienia się po północy (G0.4).
  const toDate = useMemo(() => (isSameMonth(shownMonth, new Date()) ? monthSummaryToDate(data, shownMonth.getFullYear(), shownMonth.getMonth(), dayKey(new Date())) : null), [data, shownMonth, dayTick]); // eslint-disable-line react-hooks/exhaustive-deps -- dzień zmienia wynik bez zmiany danych
  // Szacunek urlopu i L4 w zarobku (3.6): tylko gdy w miesiącu jest urlop albo L4.
  const estimate = useMemo(() => absenceEstimate(data, shownMonth.getFullYear(), shownMonth.getMonth()), [data, shownMonth]);
  // Odbiór nadgodzin w okresie rozliczeniowym (3.2).
  const timeOff = useMemo(() => timeOffBalance(data, shownMonth.getFullYear(), shownMonth.getMonth()), [data, shownMonth]);
  // Jeden region „na żywo” (audyt UI, pkt 9): zmiana tygodnia lub miesiąca ogłasza się tym samym regionem co akcje,
  // niezależnie od tego, czy zmieniono ją przyciskiem, gestem czy skrótem.
  const periodLabel = isWeek ? `${weekRangeLabel(weekStart)} · tydz. ${isoWeek(parseDayKey(weekStart).getTime()).week}` : format(month, "LLLL yyyy", { locale: pl });
  const periodSeen = useRef(periodLabel);
  useEffect(() => {
    if (periodSeen.current === periodLabel) return;
    periodSeen.current = periodLabel;
    setAnnounce(periodLabel);
  }, [periodLabel]);

  const titleOf = useMemo(() => {
    const titles = new Map(notes.map((n) => [n.id, n.locked ? "Notatka prywatna" : n.title || n.content.slice(0, 40)]));
    return (id: string) => titles.get(id) ?? "";
  }, [notes]);
  // Terminy z Kalendarza — tylko podgląd w widoku tygodnia.
  const remindersByDay = useMemo(() => {
    if (!isWeek) return NO_REMINDERS;
    const start = parseDayKey(weekStart).getTime();
    const end = parseDayKey(addDaysToKey(weekStart, 7)).getTime() - 1;
    return groupByDay(expandOccurrences(notes, start, end));
  }, [isWeek, notes, weekStart]);

  function setLayout(next: ShiftsLayout) {
    if (next === layout) return;
    if (next === "week") {
      const today = new Date();
      setWeekStart(startOfWeekKey(isSameMonth(today, month) ? dayKey(today) : dayKey(month)));
    } else {
      setMonth(startOfMonth(parseDayKey(addDaysToKey(weekStart, 3))));
    }
    layoutStore.set(next);
  }

  const thisWeek = startOfWeekKey(dayKey(new Date()));

  // Cofnij po nadpisaniu wpisu malowaniem: przywraca poprzedni wpis dnia (z notatką i godzinami).
  const toastReplaced = useCallback((key: string, previous: DayEntry, nextId: string, second?: DayEntry) => {
    const [y, m, d] = key.split("-").map(Number);
    const was = typesById.get(previous.type)?.name ?? "zmiana";
    const now = typesById.get(nextId)?.name ?? "zmiana";
    // Pędzel zostawia notatkę i odchylenie (plan 1.4) — dymek mówi, co zostało, a czego nie ma.
    const kept = [previous.note && "notatka", previous.extraMin && "odchylenie", previous.inLieu && "w zamian", previous.offSchedule && "dzień wolny"].filter(Boolean);
    toastWithUndo(`Zmieniono ${format(new Date(y, m - 1, d), "d MMMM", { locale: pl })} na ${now}`, () => restoreDays({ [key]: previous, ...(second ? { [secondShiftKey(key)]: second } : {}) }), {
      description: `Było: ${was}.${kept.length ? ` Zostało: ${kept.join(", ")}.` : ""}`,
    });
  }, [typesById]);

  // Stabilna referencja — siatka jest `memo` i nie musi się przerysowywać przy otwieraniu okien.
  const onDay = useShiftPaint({ brush, activeHours, typesById, toastReplaced, setOpenDay, setAnnounce });

  // Przenoszenie, kopiowanie i schowek — w `useShiftTransfer` (G3.2).
  const { clip, clearClip, transfer, actions, onDrop } = useShiftTransfer(setAsking);

  function copyWeek() {
    const plan = planWeekCopy(rawDays(shiftStore.get()), weekStart, dayKey(new Date()));
    if (plan.copied === 0) {
      toast("Nie ma czego kopiować", { description: "Ten tydzień nie ma zmian albo następny ma już takie same." });
      return;
    }
    if (plan.overwritten > 0) setConfirmCopy(plan);
    else runCopyWeek();
  }

  function runCopyWeek() {
    const done = copyWeekToNext(weekStart, dayKey(new Date()));
    setConfirmCopy(null);
    if (!done) return;
    const n = done.plan.copied;
    toastWithUndo(`Skopiowano tydzień na następny (${n} ${pluralPl(n, ["dzień", "dni", "dni"])})`, () => restoreDays(done.before), {
      description: done.plan.overwritten ? `Zastąpiono ${done.plan.overwritten} ${pluralPl(done.plan.overwritten, ["wpis", "wpisy", "wpisów"])}` : undefined,
    });
  }

  const monthKey = format(month, "yyyy-MM");
  // 2.5: pusty stan jest na telefonie pod siatką, a nad nią nie ma na niego miejsca (`layout-fold.spec.ts`: siatka najwyżej
  // 420 px od góry). W Grafiku bez żadnego wpisu główną akcją jest więc „Cykl” w palecie: nic się nie przesuwa po pierwszej zmianie.
  const patternInPalette = mobile && Object.keys(data.days).length === 0;

  /** Kopia poprzedniego miesiąca po dniach tygodnia (pn → pn); „Cofnij” w dymku. */
  function copyPreviousMonth() {
    const prevKey = format(new Date(month.getFullYear(), month.getMonth() - 1, 1), "yyyy-MM");
    const done = copyMonth(prevKey, monthKey, dayKey(new Date()));
    if (!done) { toast("Poprzedni miesiąc nie ma zmian do skopiowania"); return; }
    toastWithUndo(`Skopiowano ${done.copied} ${pluralPl(done.copied, ["zmianę", "zmiany", "zmian"])} z ${format(new Date(month.getFullYear(), month.getMonth() - 1, 1), "LLLL", { locale: pl })}`, () => restoreDays(done.before), {
      description: done.overwritten ? `Zastąpiono ${done.overwritten} ${pluralPl(done.overwritten, ["wpis", "wpisy", "wpisów"])}` : undefined,
    });
  }

  /** `what` — co nałożono, do dymku: „cykl” z `PatternDialog` albo „szablon „…”” z `WeekTemplateDialog` (1.16). */
  function applyPattern(steps: (string | null)[], startKey: string, length: number, anchorKey: string, skipProtected: boolean, what: string) {
    const before = applyPatternToStore(steps, startKey, length, anchorKey, skipProtected);
    // Fala pieczątek po dniach, które cykl faktycznie zmienił (kolejność dat).
    setCycleWave(Object.keys(before).sort());
    toast.success(`Nałożono ${what} na ${dniPl(length)}`, {
      action: { label: "Cofnij", onClick: () => restoreDays(before) },
    });
    haptic("success");
  }

  /**
   * Od oglądanego miesiąca w przód — tyle, ile ktoś zwykle chce mieć w telefonie.
   * Dni wysłane wcześniej, a teraz wyczyszczone, idą jako odwołane.
   */
  function exportIcs() {
    const from = dayKey(shownMonth);
    const keys = exportableShiftDays(data, from);
    const scope = icsScope(activeScheduleId());
    const exported = exportedStoreFor(scope.exportedKey);
    const cancelled = cancelledShiftDays(data, exported.get(), from);
    if (keys.length === 0 && cancelled.length === 0) {
      toast("Brak zmian do eksportu", { description: "Nanieś zmiany w tym lub kolejnych miesiącach." });
      return;
    }
    download(buildShiftsIcs(data, keys, { cancelled, uidPrefix: scope.uidPrefix }), `grafik-${format(shownMonth, "yyyy-MM")}.ics`, "text/calendar;charset=utf-8");
    exported.set(exportedAfter(exported.get(), keys, from));
    const removed = cancelled.length ? ` Odwołuje ${cancelled.length} ${pluralPl(cancelled.length, ["wyczyszczony dzień", "wyczyszczone dni", "wyczyszczonych dni"])}.` : "";
    const n = new Set(keys.map(dayOfEntryKey)).size;
    toast.success(`Pobrano ${n} ${pluralPl(n, ["dzień", "dni", "dni"])} grafiku (.ics)`, {
      description: `Otwórz plik, żeby dodać zmiany do kalendarza telefonu. Ponowny import aktualizuje wpisy.${removed}`,
    });
  }

  /** Grafik miesiąca jako PNG: moduły ładowane dopiero tu, poza paczką startową. */
  // Moduły obrazu dociągane przy wejściu w Grafik, żeby kliknięcie nie czekało na sieć (L14).
  useEffect(() => {
    void import("@/lib/shifts/monthImage");
    void import("@/lib/shifts/monthImageDraw");
  }, []);

  async function exportImage(theme: ImageTheme = imageTheme) {
    try {
      const [{ monthImageLayout }, { renderMonthCanvas, canvasToPng, shareMonthPng }] = await Promise.all([
        import("@/lib/shifts/monthImage"),
        import("@/lib/shifts/monthImageDraw"),
      ]);
      // G4.7: obraz to pokazany miesiąc i następny, z legendą rodzajów i znacznikiem „dziś”.
      const nextMonth = addMonths(shownMonth, 1);
      const layouts = [shownMonth, nextMonth].map((m) => monthImageLayout(data, m.getFullYear(), m.getMonth()));
      const blob = canvasToPng(renderMonthCanvas(layouts, 2, theme));
      const result = await shareMonthPng(blob, `grafik-${format(shownMonth, "yyyy-MM")}_${format(nextMonth, "yyyy-MM")}.png`, `Grafik — ${layouts[0].title} i ${layouts[1].title}`);
      if (result === "downloaded") toast.success("Pobrano obraz grafiku (.png)");
      else if (result === "shared") toast.success("Udostępniono grafik");
    } catch {
      toast.error("Nie udało się przygotować obrazu grafiku");
    }
  }

  // Godziny na budowach z kosztem robocizny (2.6): te same dane Nauki, co na karcie budowy.
  async function exportSiteCsv() {
    const y = shownMonth.getFullYear();
    const m = shownMonth.getMonth();
    // H3.6: plik dla szefa — bez zleceń własnych (mapa zleceń dociągana dopiero tu, poza paczką Grafiku).
    const { getJobs } = await import("@/lib/study/jobsStore");
    const csv = buildSiteTimesheetCsv({ shifts: data, sites: getStudy().sites, journal: getStudy().journal, year: y, month: m, exclude: new Set(getJobs().keys()) });
    download(csv, `godziny-na-budowach-${format(shownMonth, "yyyy-MM")}.csv`, "text/csv;charset=utf-8");
    toast.success("Pobrano godziny na budowach (.csv)", { description: "Z kosztem robocizny wg stawki z Grafiku." });
  }

  const [printing, setPrinting] = useState(false);
  const endPrint = useCallback(() => setPrinting(false), []);

  function exportCsv() {
    const csv = buildTimesheetCsv(data, shownMonth.getFullYear(), shownMonth.getMonth());
    download(csv, `karta-czasu-${format(shownMonth, "yyyy-MM")}.csv`, "text/csv;charset=utf-8");
    toast.success("Pobrano kartę czasu (.csv)", { description: "Otwórz ją w Excelu lub Arkuszach Google." });
  }

  return (
    // Telefon i laptop: jedna kolumna w dawnej kolejności (`contents` + `order`). Szeroki ekran (xl):
    // siatka po lewej, po prawej przyklejony panel — „Teraz”, paleta zmian i podsumowanie są pod ręką
    // przy malowaniu dni i przewijaniu (plan UI 2.3).
    // PW1: pod nagłówkiem jest jeszcze przyklejona paleta zmian (na tablecie bywa w dwóch rzędach) — fokus ma się zatrzymać pod nią.
    <div className="max-xl:[&_:is(a,button,input,select)]:scroll-mt-17 sm:max-xl:[&_:is(a,button,input,select)]:scroll-mt-32 flex flex-col gap-2 sm:gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-8 short:grid short:grid-cols-[auto_minmax(0,1fr)_auto] short:items-center short:gap-x-3 short:gap-y-2">
      <div className="contents xl:flex xl:flex-col xl:gap-5 xl:min-w-0">
        {/* Telefon: wiersz „Grafik: …” na całą szerokość, grafiki rozwijają się pod nim (5.5). Od sm — zawsze widoczne. */}
        <div className="order-0 w-full space-y-2">
          <ShiftsHint />
          <div className="flex items-center gap-2 sm:contents">
            <button type="button" aria-expanded={switcherOpen} aria-controls="shift-schedules" onClick={() => setSwitcherOpen((o) => !o)}
              className="sm:hidden pressable flex min-w-0 flex-1 items-center justify-between gap-2 h-10 coarse:h-11 px-3 rounded-control border border-border/60 bg-card text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
              {/* „Grafik:” tylko dla czytnika — obok stoi przełącznik widoku, a nazwa grafiku ma się zmieścić. */}
              <span className="min-w-0 truncate"><span className="sr-only">Grafik: </span>{activeScheduleName}{effectiveOverlay ? ` · nakładka: ${overlayScheduleName}` : ""}</span>
              <ChevronDown className={cn("size-4 shrink-0 transition-transform", switcherOpen && "rotate-180")} aria-hidden />
            </button>
            {/* Faza 3 planu wyglądu: Cofnij i Ponów w rzędzie z grafikiem, przełącznik widoku obok tytułu (wyżej). */}
            {mobile && undoGroup}
          </div>
          <div id="shift-schedules" className={cn(!switcherOpen && "hidden", "sm:block")}>
            <ScheduleSwitcher overlayId={effectiveOverlay} onOverlayChange={setOverlayId} />
          </div>
        </div>
        {commonFree !== null && (
          <p className="ui-hint order-0 w-full px-1">Wspólne wolne dni w tym miesiącu (w obu grafikach): <span className="font-semibold text-foreground tabular-nums">{commonFree}</span></p>
        )}
        {/* Komputer: przełącznik widoku tutaj; telefon — w rzędzie z wyborem grafiku (wyżej).
            Pusty rząd na telefonie (miesiąc) dokładałby sam odstęp `gap-5`, więc go nie ma. */}
        {(!mobile || isWeek) && <div className="order-2 flex flex-wrap items-center justify-between gap-2">
          {!mobile && viewToggle}
          {isWeek && (
            <div className="flex flex-wrap items-center gap-1">
              {weekStart !== thisWeek && (
                <Button type="button" onClick={() => setWeekStart(thisWeek)}
                  variant="ghost" size="sm" className="text-primary-ink hover:bg-primary/10 hover:text-primary-ink coarse:h-11">
                  Ten tydzień
                </Button>
              )}
              <Button type="button" onClick={copyWeek}
                variant="ghost" className={TOOLBAR_BTN}>
                <CalendarRange className="size-4" /> Skopiuj ten tydzień na następny
              </Button>
              <Button type="button" onClick={() => setRangeOpen(true)} variant="ghost" className={TOOLBAR_BTN}>
                <CalendarRange className="size-4" /> Kopiuj zakres dni
              </Button>
            </div>
          )}
        </div>}

        <MonthNav
          className="order-3 justify-between sm:justify-center sm:gap-4"
          label={isWeek ? `${weekRangeLabel(weekStart)} · tydz. ${isoWeek(parseDayKey(weekStart).getTime()).week}` : format(month, "LLLL yyyy", { locale: pl })}
          capitalize={!isWeek}
          onPrev={() => (isWeek ? setWeekStart((w) => addDaysToKey(w, -7)) : setMonth((m) => addMonths(m, -1)))}
          onNext={() => (isWeek ? setWeekStart((w) => addDaysToKey(w, 7)) : setMonth((m) => addMonths(m, 1)))}
          prevLabel={isWeek ? "Poprzedni tydzień" : "Poprzedni miesiąc"}
          nextLabel={isWeek ? "Następny tydzień" : "Następny miesiąc"}
          onCurrent={() => (isWeek ? setWeekStart(thisWeek) : setMonth(startOfMonth(new Date())))}
          currentHint={isWeek ? "Wróć do bieżącego tygodnia" : "Wróć do bieżącego miesiąca"}
        >
          {!mobile && undoGroup}
        </MonthNav>
        {mobile && <PageActions><div data-inline-actions>{viewToggle}</div></PageActions>}

        {/* Telefon: `contents` — podpowiedzi są tu tylko dla czytnika albo w dymku, pusty blok dokładałby odstęp nad siatką. */}
        <div className="order-7 space-y-5 max-sm:contents short:col-span-full">
          <p role="status" aria-live="polite" className="sr-only">{announce}</p>


          {/* Telefon: obie podpowiedzi to jednorazowa karteczka pod siatką (1.4: nad nią odsuwała dni poza pierwszy ekran). Wcześniej był to dymek nad dolnym paskiem,
              ale zasłaniał dwa tygodnie miesiąca, który objaśniał. Po „Rozumiem” zostają tylko dla czytnika ekranu
              (aria-describedby siatki). */}
          <div className={cn(mobile && (moveHintSeen ? "contents" : cn(cardVariant("inset"), "order-9 space-y-0.5 px-3 py-2")))}>
          <p id="shift-brush-hint" className={cn("ui-hint px-1 short:hidden", mobile && moveHintSeen && "sr-only")}>{brushHint(brush, typesById, activeHours)}</p>

          {/* Schowek jako osobny chip: widoczny także po „Rozumiem” i nie znika razem z podpowiedzią. */}
          {clip && (
            <div className="order-7 flex flex-wrap items-center gap-2 px-1 text-xs">
              <span className="rounded-control bg-muted px-2 py-1 font-medium text-foreground">
                Schowek: {typesById.get(clip.type)?.name ?? "wpis"}{clip.note ? " z notatką" : ""}
              </span>
              <button type="button" onClick={clearClip}
                className="rounded-control px-2 py-1 coarse:py-2 font-medium text-primary-ink hover:bg-primary/10 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                Wyczyść
              </button>
            </div>
          )}

          {/* Podpowiedź o przenoszeniu: po „Rozumiem” zostaje tylko dla czytnika ekranu (aria-describedby siatki). */}
          <p id="shift-move-hint" className={cn("ui-hint px-1 short:hidden", moveHintSeen && "sr-only")}>
            {IS_TOUCH
              ? "Przytrzymaj zmianę, żeby ją przenieść albo skopiować."
              // C3: skróty klawiatury są na liście pod „?”; przy siatce słyszy je tylko czytnik ekranu.
              : <>Przeciągnij zmianę na inny dzień, żeby ją przenieść (z Alt — skopiować). Skróty klawiatury: „?”.<span className="sr-only"> Shift+strzałki przenoszą zmianę, Alt+Shift+strzałki kopiują, {modShortcut("C")} i {modShortcut("V")} kopiują wpis dnia.</span></>}
            {!moveHintSeen && (
              <button type="button" onClick={dismissMoveHint}
                className="relative ml-1 inline-flex items-center rounded-control px-1.5 py-0.5 coarse:py-2 coarse:after:absolute coarse:after:-inset-y-1.5 coarse:after:inset-x-0 coarse:after:content-[''] font-medium text-primary-ink hover:bg-primary/10 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                Rozumiem
              </button>
            )}
          </p>
          </div>

        </div>
        <div className="order-8 flex flex-col short:col-span-full">
          {/* Telefon: pusty miesiąc pod siatką — siatka zostaje w pierwszym ekranie (Faza 3 planu wyglądu). */}
          <EmptyShifts className="max-sm:order-1 max-sm:mb-0 max-sm:mt-3" days={data.days} isWeek={isWeek} weekStart={weekStart} monthKey={monthKey} hasTemplates={weekTemplates(data.patterns).length > 0} patternInPalette={patternInPalette}
            onPattern={() => setPatternOpen(true)} onTemplate={() => setTemplateOpen(true)} onCopyPreviousMonth={copyPreviousMonth} />
          <ShiftDnd days={data.days} second={data.second} typesById={typesById} onTransfer={onDrop}>
            {isWeek ? (
              <ShiftWeekView weekStart={weekStart} days={data.days} second={data.second} typesById={typesById} remindersByDay={remindersByDay} titleOf={titleOf}
                onDay={onDay} onWeekChange={setWeekStart} describedBy="shift-brush-hint shift-move-hint" actions={actions} />
            ) : (
              <ShiftMonthGrid month={month} days={data.days} second={data.second} typesById={typesById} onDay={onDay} onMonthChange={setMonth} shortRestDays={shortRestDays} overlay={overlayGrid} nightFrom={data.nightFrom} describedBy="shift-brush-hint shift-move-hint" actions={actions} />
            )}
          </ShiftDnd>

        </div>
        {/* Telefon: eksporty w jednym menu „Udostępnij” — pod siatką nie ma trzech wrapujących się przycisków. */}
        <div className="order-9 flex justify-end sm:hidden short:col-span-full">
          <ShiftExportMenu onCsv={exportCsv} onSiteCsv={exportSiteCsv} onIcs={exportIcs} onPrint={() => setPrinting(true)} onImage={(t) => { void exportImage(t); }} />
        </div>
        <div className="order-9 hidden sm:flex flex-wrap justify-end gap-1 short:col-span-full">
          <ShiftExportToolbar imageTheme={imageTheme} onImageTheme={setImageTheme} onCsv={exportCsv} onSiteCsv={exportSiteCsv} onIcs={exportIcs} onPrint={() => setPrinting(true)} onImage={(t) => { void exportImage(t); }} />
        </div>

      </div>

      <aside aria-label="Panel Grafiku" className="contents xl:flex xl:flex-col xl:gap-5 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto xl:overscroll-contain xl:scroll-fade-y xl:pb-2">
        {/* Telefon: „Następna zmiana” pod siatką — siatka zostaje w pierwszym ekranie (Faza 3 planu wyglądu). */}
        <div className="order-1 max-sm:order-9 empty:hidden short:col-span-full">
          <NowCard data={data} />
        </div>
        {/* G2.5: na telefonie i tablecie pasek pędzli zostaje przy górze podczas przewijania siatki.
            Pod nim pod-panel „Własne godziny” przewija się normalnie, bo bywa wysoki. */}
        <div className="order-4 max-xl:sticky max-xl:top-(--app-header-h,0px) [html.header-hidden_&]:max-xl:top-0 max-xl:z-raised max-xl:bg-background/95 max-xl:backdrop-blur-xs max-xl:pb-1 short:col-span-full">
          <BrushBar
            types={data.types}
            brush={brush}
            onBrush={setBrush}
            onEditType={setEditingType}
            onAddType={() => setEditingType("new")}
            onPattern={() => setPatternOpen(true)}
            patternPrimary={patternInPalette}
            onTemplate={() => setTemplateOpen(true)}
          />
        </div>
        {brushType && isWorkType(brushType) && (
          // Telefon: „Własne godziny” pod siatką (Faza 3 planu wyglądu) — nad nią odsuwały siatkę o rząd.
          <div className="order-4 max-sm:order-8 short:col-span-full">
            <BrushHours key={brushType.id} type={brushType} hours={activeHours}
              onChange={(hours) => setBrushHours(hours ? { typeId: brushType.id, hours } : null)} />
          </div>
        )}
        <div className="order-6 empty:hidden short:col-span-full">
          {data.types.length === 0 && (
            <NoShiftTypes onAdd={() => setEditingType("new")} onRestore={() => { addDefaultShiftTypes(); setBrush({ kind: "type", id: DEFAULT_SHIFT_TYPES[0].id }); }} />
          )}

        </div>
        <div className="order-10 @container short:col-span-full">
          <ShiftSummary summary={summary} sundays={sundays} yearOvertime={yearOvertime} hourlyRate={hourlyRateIn(data, format(shownMonth, "yyyy-MM"))} nightRate={nightRateFor(shownMonth.getFullYear(), shownMonth.getMonth(), data.nightRate)} workSystem={data.workSystem} settlementMonths={data.settlementMonths} fte={data.fte} monthLabel={format(shownMonth, "LLLL yyyy", { locale: pl })} monthKey={format(shownMonth, "yyyy-MM")} onOpenSettings={() => setSettingsOpen(true)} onOpenDay={setOpenDay} onOpenMonth={(key) => { const [y, mo] = key.split("-").map(Number); setMonth(new Date(y, mo - 1, 1)); }} toDate={toDate} estimate={estimate} timeOff={timeOff} compact={mobile} />
        </div>
      </aside>

      {printing && (
        <PrintRoot testId="shifts-print" onDone={endPrint}>
          <ShiftPrintList data={data} month={shownMonth} />
        </PrintRoot>
      )}

      <TransferChooser
        pending={asking}
        canSwap={!!asking && !!data.days[asking.to]}
        label={asking ? `${typesById.get(data.days[asking.from]?.type ?? "")?.name ?? "Zmiana"}: ${shortDate(asking.from)} → ${shortDate(asking.to)}` : ""}
        onChoose={(mode) => { if (asking) transfer(asking.from, asking.to, mode); setAsking(null); }}
        onClose={() => setAsking(null)}
      />

      <AlertDialog open={confirmCopy !== null} onOpenChange={(o) => { if (!o) setConfirmCopy(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Nadpisać {confirmCopy?.overwritten} {pluralPl(confirmCopy?.overwritten ?? 0, ["dzień", "dni", "dni"])} w następnym tygodniu?</AlertDialogTitle>
            <AlertDialogDescription>
              Skopiowanie tygodnia zastąpi wpisy, które następny tydzień już ma w tych dniach. Da się to cofnąć.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction onClick={runCopyWeek}>Nadpisz i skopiuj</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShiftSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={data} />

      <ShiftTypeDialog
        type={editingType === "new" ? null : editingType}
        open={editingType !== null}
        onOpenChange={(o) => { if (!o) setEditingType(null); }}
        onSaved={(t) => setBrush({ kind: "type", id: t.id })}
        onDeleted={() => setBrush({ kind: "inspect" })}
      />
      <DayDialog dayKey={openDay} entry={openDay ? data.days[openDay] : undefined} second={openDay ? data.second?.[openDay] : undefined} types={data.types} onOpenChange={(o) => { if (!o) setOpenDay(null); }} />
      <RangeCopyDialog open={rangeOpen} onOpenChange={setRangeOpen} defaultFrom={isWeek ? weekStart : dayKey(new Date())} onCopy={copyRangeAction} />
      <PatternDialog
        open={patternOpen}
        onOpenChange={setPatternOpen}
        types={data.types}
        patterns={cyclePatterns(data.patterns)}
        defaultStart={isWeek ? weekStart : defaultPatternStart(data.days, dayKey(month).slice(0, 7), dayKey(new Date()))}
        onApply={applyPattern}
        overlapOf={patternOverlapInStore}
      />
      <WeekTemplateDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        types={data.types}
        templates={weekTemplates(data.patterns)}
        weekSteps={isWeek ? weekTemplateSteps(data.days, weekStart, data.types) : null}
        target={isWeek
          ? { label: "ten tydzień", startKey: weekStart, length: 7 }
          : { label: "cały miesiąc", startKey: `${monthKey}-01`, length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }}
        onApply={applyPattern}
      />
    </div>
  );
}
