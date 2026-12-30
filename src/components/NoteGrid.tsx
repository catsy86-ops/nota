import { countRender } from "@/lib/renderProbe";
import { toast } from "sonner";
import { smoothBehavior } from "@/lib/scrollBehavior";
import { useRef, useEffect, useLayoutEffect, useCallback, memo, useMemo, useState, forwardRef } from "react";
import type { CardExitIntent } from "@/lib/cardMotion";
import { AnimatePresence } from "framer-motion";
import { useSortable, SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { useViewPrefs, type Layout } from "@/lib/viewPrefs";
import { PrivateNoteGate } from "@/components/vault/PrivateNoteGate";
import { NoteViewActionsProvider } from "@/hooks/NoteViewActionsContext";
import { type NoteViewActions } from "@/hooks/useNoteViewActions";
import type { useNotes } from "@/hooks/useNotes";
import { GRID_TAB_ATTR, noteBody, registerGridNavSection, useIsGridNavFocused, useIsGridNavTabStop, setGridNavFocus, type GridNavHandlers } from "@/lib/gridKeyboardNav";
import { suppressTabStops } from "@/lib/rovingTabStops";
import { useMasonrySpans } from "@/hooks/useMasonrySpans";

/** Odstępy kafli dla każdej gęstości — jedna tabela zamiast czterech warunków. Domyślna na krok 4 px (12/16 px zamiast 10/12 px). */
// `rowTrail`: ujemny margines mozaiki — margines ostatniego wiersza kart nie dokłada się do odstępu między sekcjami (Faza 8).
const DENSITY_GAPS: Record<string, { gap: string; listGap: string; columnGap: string; rowGap: string; rowTrail: string }> = {
  compact: { gap: "gap-2", listGap: "space-y-2", columnGap: "gap-x-2", rowGap: "mb-2", rowTrail: "-mb-2" },
  normal: { gap: "gap-3 sm:gap-4", listGap: "space-y-3 sm:space-y-4", columnGap: "gap-x-3 sm:gap-x-4", rowGap: "mb-3 sm:mb-4", rowTrail: "-mb-3 sm:-mb-4" },
  comfy: { gap: "gap-5", listGap: "space-y-5", columnGap: "gap-x-5", rowGap: "mb-5", rowTrail: "-mb-5" },
};
import { getPendingAnchorId } from "@/lib/viewChange";
import { onNoteRenderRequest } from "@/lib/gridReveal";


interface SortableNoteCardProps {
  note: ReturnType<typeof useNotes>["notes"][number];
  index: number;
  layout: Layout;
  selected: boolean;
}

const SortableNoteCard = memo(function SortableNoteCard({ layout, note, index, selected }: SortableNoteCardProps) {
  // Odłożenie karty (i przesuwanie sąsiadów) z łagodnym, papierowym przeskokiem:
  // krzywa z minimalnym przestrzałem daje mikro-odbicie zamiast sztywnego dojazdu.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: note.id,
    transition: { duration: 240, easing: "cubic-bezier(0.22, 1.15, 0.36, 1)" },
  });
  const baseTransform = CSS.Transform.toString(transform);
  const style = {
    // „Uniesienie”: lekki obrót i skala dopisane do transformu dnd-kit; po upuszczeniu
    // wracają przez to samo przejście, co daje odłożenie z odbiciem.
    transform: isDragging ? `${baseTransform ?? ""} scale(1.02) rotate(1.2deg)`.trim() : baseTransform,
    transition,
    zIndex: isDragging ? 50 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-card transition-[box-shadow,opacity,outline-color] duration-fast outline-solid outline-2 outline-offset-2 outline-transparent",
        // Siatka: kafel wypełnia wysokość wiersza — bez tego niższe kafle zostawiały dziury pod sobą.
        layout === "grid" && "h-full [&>div]:h-full [&>div>.note-card]:h-full",
        isDragging && "opacity-90 shadow-elevation-3",
        // Miękki wskaźnik miejsca docelowego pod kartą, nad którą jest przeciągana.
        isOver && !isDragging && "outline-dashed outline-primary/40",
      )}
    >
      <PrivateNoteGate note={note} index={index} selected={selected} dragAttributes={attributes} dragListeners={listeners} />
    </div>
  );
});

/**
 * Render na żądanie (Cykl 3): pierwszy ekran od razu, kolejne paczki dopiero, gdy strażnik pod listą zbliża się
 * do ekranu (zapas `REVEAL_MARGIN`). Wcześniej reszta dociągała się w tle, aż w DOM były wszystkie karty — przy 3000
 * notatkach przebudowa siatki po wpisaniu zapytania trwała kilkanaście sekund na telefonie (pomiar CPU ×4,
 * `docs/PERFORMANCE.md`). Teraz w DOM jest tyle kart, ile użytkownik przewinął. Bez `IntersectionObserver` (jsdom,
 * stare przeglądarki) zostaje dociąganie w wolnych chwilach.
 */
const FIRST_BATCH = 24;
const NEXT_BATCH = 48;
const REVEAL_MARGIN = "0px 0px 1200px 0px";
type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

function useRenderedCount(total: number, initial: number, sentinel: React.RefObject<HTMLElement | null>): [number, (n: number) => void] {
  const [count, setCount] = useState(() => Math.min(total, Math.max(FIRST_BATCH, initial)));
  useEffect(() => {
    if (count >= total) return;
    const grow = () => setCount((c) => Math.min(total, c + NEXT_BATCH));
    const el = sentinel.current;
    if (el && typeof IntersectionObserver !== "undefined") {
      // Nowy obserwator po każdej paczce: jego pierwsze wywołanie mówi, czy strażnik wciąż jest blisko (krótka lista
      // na wysokim ekranie dociągnie się od razu, bez przewijania).
      const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) grow(); }, { rootMargin: REVEAL_MARGIN });
      io.observe(el);
      return () => io.disconnect();
    }
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(grow, { timeout: 200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(grow, 16);
    return () => window.clearTimeout(id);
  }, [count, total, sentinel]);
  const ensure = useCallback((n: number) => setCount((c) => (n > c ? Math.min(total, n) : c)), [total]);
  return [Math.min(count, total), ensure];
}

/** Powyżej tylu kart siatka nie animuje przesunięć — pomiar każdej karty kosztuje więcej, niż daje płynność. */
const LAYOUT_ANIMATION_LIMIT = 40;

interface NoteGridProps extends Omit<NoteViewActions, "selectionMode" | "onToggleSelect"> {
  notes: ReturnType<typeof useNotes>["notes"];
  selectedIds?: Set<string>;
  selectionMode?: boolean;
  onToggleSelect?: (id: string, shiftKey: boolean) => void;
  /**
   * Pozycja tej siatki w nawigacji klawiaturą, gdy strona renderuje kilka
   * (widok „Notatki”: 0 = Przypięte, 1 = Inne). Strzałki przechodzą między
   * sekcjami w tej kolejności, jak po jednej liście.
   */
  navOrder?: number;
  /** Widok Terminy — patrz `NoteViewActions.reminderActions`. */
  reminderActions?: boolean;
  /** Skrzynka — patrz `NoteViewActions.inboxAge`. */
  inboxAge?: boolean;
  /** Trwa wyszukiwanie: wyniki podmieniają się bez animacji przesunięć (patrz `animateLayout`). */
  searching?: boolean;
}

export function NoteGrid({
  notes, onUpdate, onDelete: onDeleteProp, onTogglePin, onDuplicate, onArchive: onArchiveProp, onUnarchive, isArchived, onMoveToFolder, getVersions, onSaveVersion, onRestoreVersion, onPresent, knownTitles, onWikiClick, wikiIndex, onOpenNote, selectedIds, selectionMode, onToggleSelect, navOrder = 0, reminderActions, inboxAge, searching = false,
}: NoteGridProps) {
  countRender("NoteGrid");
  // Zapamiętujemy, co użytkownik zrobił z kartą, żeby jej wyjście (AnimatePresence `custom`)
  // „leciało” w stronę celu: kosz albo archiwum. Dotyczy też skrótów i przesunięcia palcem.
  const [exitIntent, setExitIntent] = useState<CardExitIntent | undefined>();
  const onDelete = useCallback((id: string) => {
    setExitIntent({ id, kind: "trash" });
    onDeleteProp(id);
  }, [onDeleteProp]);
  const onArchive = useMemo(() => (onArchiveProp ? (id: string) => {
    setExitIntent({ id, kind: "archive" });
    onArchiveProp(id);
  } : undefined), [onArchiveProp]);
  // Stabilna wartość kontekstu — inaczej każdy render siatki przerysowuje wszystkie karty mimo `memo`.
  // Przy wyszukiwaniu nie: zawężenie z tysięcy kart do kilkudziesięciu montowało je z pomiarem `layout`, a każda karta
  // wymuszała przeliczenie stylu całej strony (~0,8 s przy 3000 notatkach i dławieniu ×4, pomiar 2026-12-07).
  const animateLayout = !searching && notes.length <= LAYOUT_ANIMATION_LIMIT;
  const noteViewActions = useMemo<NoteViewActions>(() => ({
    onUpdate, onDelete, onTogglePin, onDuplicate, onArchive, onUnarchive, isArchived, onMoveToFolder,
    getVersions, onSaveVersion, onRestoreVersion, onPresent, knownTitles, onWikiClick, wikiIndex, onOpenNote, selectionMode, onToggleSelect, animateLayout, reminderActions, inboxAge,
  }), [onUpdate, onDelete, onTogglePin, onDuplicate, onArchive, onUnarchive, isArchived, onMoveToFolder,
    getVersions, onSaveVersion, onRestoreVersion, onPresent, knownTitles, onWikiClick, wikiIndex, onOpenNote, selectionMode, onToggleSelect, animateLayout, reminderActions, inboxAge]);
  const storedPrefs = useViewPrefs();
  // Tablica renderuje każdą kolumnę jako jednokolumnową listę; tabela i galeria nie używają siatki.
  const prefs = useMemo(
    () => (storedPrefs.layout === "board" || storedPrefs.layout === "table" || storedPrefs.layout === "gallery" ? { ...storedPrefs, layout: "list" as const } : storedPrefs),
    [storedPrefs],
  );
  const boardColumn = storedPrefs.layout === "board";
  const noteIds = useMemo(() => notes.map((n) => n.id), [notes]);
  // Zmiana widoku z zachowaniem miejsca (`changeView`): od razu do kafla u góry ekranu i ekran pod nim.
  const [anchorCount] = useState(() => {
    const id = getPendingAnchorId();
    const idx = id ? notes.findIndex((n) => n.id === id) : -1;
    return idx < 0 ? 0 : idx + 1 + FIRST_BATCH;
  });
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [renderedCount, ensureRendered] = useRenderedCount(notes.length, anchorCount, sentinelRef);
  /** Dorysowuje karty aż do tej notatki (i paczkę za nią); `true`, gdy notatka jest w tej siatce. */
  const renderUpTo = useCallback((id: string) => {
    const idx = notes.findIndex((n) => n.id === id);
    if (idx < 0) return false;
    ensureRendered(idx + 1 + FIRST_BATCH);
    return true;
  }, [notes, ensureRendered]);
  useEffect(() => onNoteRenderRequest(renderUpTo), [renderUpTo]);
  const renderedNotes = renderedCount >= notes.length ? notes : notes.slice(0, renderedCount);
  const renderedIds = renderedCount >= notes.length ? noteIds : noteIds.slice(0, renderedCount);
  const gridRef = useRef<HTMLDivElement>(null);

  const colsCount = useCallback(() => {
    if (prefs.layout === "list") return 1;
    if (!gridRef.current) return 1;
    // Siatka i mozaika to siatki CSS — liczba kolumn wprost z wyliczonego szablonu.
    return Math.max(1, getComputedStyle(gridRef.current).gridTemplateColumns.split(" ").filter(Boolean).length);
  }, [prefs.layout]);

  useMasonrySpans(gridRef, prefs.layout === "masonry", "[data-note-id-wrap]");

  // Faza 7 planu wyglądu: kolumna ma co najmniej 15rem, więc w wąskim miejscu (prawa kolumna Dziś, okno ~700 px)
  // siatka ma jedną ścieżkę. Karta szeroka i edytowana rozpina się na dwie tylko przy 2+ ścieżkach (`data-multi`, features.css);
  // `span 2` przy jednej ścieżce dokładał niejawną drugą kolumnę i rozpychał siatkę.
  useLayoutEffect(() => {
    const root = gridRef.current;
    if (!root || prefs.layout === "list" || typeof ResizeObserver === "undefined") { if (root) delete root.dataset.multi; return; }
    const mark = () => { root.toggleAttribute("data-multi", colsCount() > 1); };
    mark();
    const ro = new ResizeObserver(mark);
    ro.observe(root);
    return () => ro.disconnect();
  }, [prefs.layout, prefs.columns, prefs.autoColumns, colsCount]);

  // Ta siatka tylko zgłasza swoje notatki i akcje; klawiszy nasłuchuje jeden
  // globalny właściciel w `gridKeyboardNav` — patrz komentarz w tym module.
  const noteIdsKey = noteIds.join(",");
  // Handlery siatki są w ref, aktualizowanym po każdym zatwierdzeniu renderu. Sekcja rejestruje się tylko przy zmianie
  // kolejności albo listy kafli, żeby zmiana `notes` albo callbacku jej nie wyrejestrowywała (a czyszczenie podglądu
  // przy wyrejestrowaniu zamykało czytnik po Ctrl+kliku na link w panelu „Obok”).
  const navHandlers = useRef<GridNavHandlers | null>(null);
  const clickCardControl = (id: string, label: string, missing?: () => void) => {
    const find = () => gridRef.current?.querySelector<HTMLElement>(`[data-note-id-wrap="${window.CSS.escape(id)}"] [aria-label="${label}"]`) ?? null;
    const now = find();
    if (now) { now.click(); return; }
    gridRef.current?.querySelector<HTMLElement>(`[data-note-id-wrap="${window.CSS.escape(id)}"] [aria-label="Więcej opcji"]`)?.click();
    let tries = 0;
    const retry = () => {
      const el = find();
      if (el) { el.click(); return; }
      if (++tries < 10) requestAnimationFrame(retry);
      else missing?.();
    };
    requestAnimationFrame(retry);
  };
  const whenRendered = (id: string, run: (el: HTMLElement) => void) => {
    const find = () => gridRef.current?.querySelector<HTMLElement>(`[data-note-id-wrap="${window.CSS.escape(id)}"]`) ?? null;
    const now = find();
    if (now) { run(now); return; }
    if (!renderUpTo(id)) return;
    let tries = 0;
    const retry = () => {
      const el = find();
      if (el) run(el);
      else if (++tries < 10) requestAnimationFrame(retry);
    };
    requestAnimationFrame(retry);
  };
  useLayoutEffect(() => {
  navHandlers.current = {
    onDelete,
    onArchive: isArchived ? undefined : onArchive,
    onTogglePin,
    onDuplicate,
    onOpenReminder: (id) => {
      // Ten sam przycisk dzwonka co na kaflu — okno przypomnienia otwiera się w tym samym miejscu.
      const bell = gridRef.current?.querySelector(`[data-note-id-wrap="${id}"] [title="Przypomnienie"]`) as HTMLElement | null;
      bell?.click();
    },
    // M i L (5.4): jak R — te same przyciski co na kaflu, więc okno otwiera się przy kaflu. Wybór folderu
    // i etykiet jest w „Więcej opcji”, które montuje się dopiero po rozwinięciu — wtedy najpierw je rozwijamy.
    onOpenFolder: (id) => clickCardControl(id, "Folder", () => toast.info("Nie ma jeszcze folderów — dodaj folder w pasku bocznym")),
    onOpenLabels: (id) => clickCardControl(id, "Etykiety"),
    onToggleFavorite: (id) => {
      const note = notes.find((n) => n.id === id);
      if (note) onUpdate?.(id, { favorite: !note.favorite });
    },
    // Karta może być jeszcze niezamontowana (render przy przewijaniu): najpierw dorysowanie, potem DOM w następnej klatce.
    openNote: (id) => whenRendered(id, (el) => noteBody(el)?.click()),
    scrollToNote: (id) => whenRendered(id, (el) => el.scrollIntoView({ block: "nearest", behavior: smoothBehavior() })),
    colsCount,
    columns: boardColumn,
  };
  });
  useEffect(() => {
    const handlers = new Proxy({} as GridNavHandlers, { get: (_, key) => navHandlers.current?.[key as keyof GridNavHandlers] });
    return registerGridNavSection(navOrder, noteIdsKey ? noteIdsKey.split(",") : [], handlers);
  }, [navOrder, noteIdsKey]);

  // Domyślna gęstość na krok 4 px (12/16 px zamiast 10/12 px); zwarta i wygodna bez zmian.
  const { gap, listGap, columnGap, rowGap, rowTrail } = DENSITY_GAPS[prefs.density] ?? DENSITY_GAPS.normal;

  let containerClass: string;
  if (prefs.layout === "list") {
    // Lista przy lewej krawędzi, jak pasek „Zapisz notatkę” i nagłówki sekcji (wyśrodkowana rozjeżdżała się z nimi).
    containerClass = `${boardColumn ? "w-full" : "max-w-2xl"} ${listGap}`;
  } else {
    // Na telefonie 3–4 kolumny się nie mieszczą — ręczny wybór 2+ daje tam 2, jak „Auto” (wcześniej spadał do 1).
    const cols = prefs.autoColumns
      ? "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]"
      : prefs.columns === 1 ? "grid-cols-1"
      : prefs.columns === 2 ? "grid-cols-2"
      : prefs.columns === 3 ? "grid-cols-2 lg:grid-cols-3"
      : "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
    // Mozaika: ta sama siatka kolumn, wiersze po 4 px i odstęp pionowy jako margines karty (`useMasonrySpans`).
    containerClass = prefs.layout === "grid"
      // Wiersz ma wysokość swojego najwyższego kafla (nie najwyższego w całej siatce, jak przy `auto-rows-fr`).
      ? `grid ${cols} ${gap} note-grid-fill`
      : `grid ${cols} ${columnGap} ${rowTrail} auto-rows-[4px] items-start`;
  }


  return (
    <NoteViewActionsProvider value={noteViewActions}>
    <SortableContext items={renderedIds} strategy={rectSortingStrategy}>
      {/* Bez `key` = układ: zmiana widoku nie remontuje kafli (fokus, edycja w kaflu, przewinięcie) —
          przejście i zachowanie miejsca robi `changeView`. */}
      {/* `data-cv`: kafle poza ekranem bez stylów i układu (`content-visibility`, index.css) — mozaika
          potrzebuje prawdziwych wysokości do rozpiętości, więc tylko lista, siatka i tablica. */}
      {/* `transition-none`: `duration-base` jest dla animacji wejścia, ale w Tailwind 4 ustawia też czas przejść, a domyślna
          właściwość to `all` — zmiana gęstości animowała `gap`, ekran dojeżdżał 220 ms i kotwica widoku chybiała o 8 px. */}
      <div ref={gridRef} data-cv={prefs.layout !== "masonry" || undefined} className={cn(containerClass, "animate-in fade-in-0 duration-base transition-none")}>
        <AnimatePresence mode="popLayout" custom={exitIntent}>
          {renderedNotes.map((note, i) => (
            <GridItem key={note.id} note={note} index={i} layout={prefs.layout} rowGap={rowGap} selected={selectedIds?.has(note.id) ?? false} />
          ))}
        </AnimatePresence>
      </div>
      {/* Strażnik renderu na żądanie: gdy zbliża się do ekranu, siatka dorysowuje kolejną paczkę kart. */}
      {renderedCount < notes.length && <div ref={sentinelRef} aria-hidden className="h-px w-full" data-grid-sentinel />}

    </SortableContext>
    </NoteViewActionsProvider>
  );
}

/**
 * Kafel w siatce z pierścieniem fokusu klawiatury. Sam pyta, czy ma fokus —
 * strzałka przerysowuje tylko kafel, który go stracił, i ten, który dostał.
 */
// forwardRef: `AnimatePresence mode="popLayout"` mierzy bezpośrednie dziecko przez ref.
const GridItem = memo(forwardRef<HTMLDivElement, SortableNoteCardProps & { rowGap: string }>(function GridItem({ note, index, layout, rowGap, selected }, ref) {
  const focused = useIsGridNavFocused(note.id);
  // Q5.1: przyciski nieaktywnego kafla poza kolejką Tab — do siatki wchodzi się jednym Tab, dalej strzałki.
  const tabStop = useIsGridNavTabStop(note.id);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => (tabStop || !wrapRef.current ? undefined : suppressTabStops(wrapRef.current)), [tabStop]);
  return (
    <div
      ref={(el) => {
        wrapRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      data-note-idx={index}
      data-note-id-wrap={note.id}
      data-note-wide={(note.wide && layout !== "list") || undefined}
      onClickCapture={() => setGridNavFocus(note.id)}
      // Q5.1: wejście na kafel klawiszem `Tab` ustawia fokus siatki — strzałki ruszają od niego.
      onFocus={(e) => { if (e.target.hasAttribute(GRID_TAB_ATTR)) setGridNavFocus(note.id); }}
      className={cn(
        "note-lift rounded-card transition-shadow",
        // Odstęp pionowy mozaiki jako margines opakowania — `useMasonrySpans` wlicza go w wysokość.
        layout === "masonry" ? rowGap : layout === "grid" ? "h-full" : "",
        focused && "ring-2 ring-ring ring-offset-2 ring-offset-background"
      )}
    >
      <SortableNoteCard note={note} index={index} layout={layout} selected={selected} />
    </div>
  );
}));
