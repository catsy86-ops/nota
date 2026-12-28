import { smoothBehavior } from "@/lib/scrollBehavior";
import { useSyncExternalStore } from "react";

/**
 * Nawigacja klawiaturą po siatce notatek — jeden właściciel na całą stronę.
 *
 * Wcześniej każdy `NoteGrid` rejestrował własny `window.addEventListener("keydown")`
 * z lokalnym `focusedIdx`. Widok „Notatki” renderuje jednak dwie siatki
 * („Przypięte” i „Inne”), więc każdy klawisz był obsługiwany dwa razy: strzałka
 * podświetlała dwie notatki, Enter otwierał dwa edytory, a `Delete` wyrzucał do
 * kosza dwie notatki. Tutaj stan fokusu i podglądu jest globalny, a sekcje
 * (siatki) tylko zgłaszają swoje notatki i akcje — strzałki przechodzą więc
 * płynnie z przypiętych do pozostałych, jak po jednej liście.
 */

export interface GridNavHandlers {
  onDelete: (id: string) => void;
  onArchive?: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onDuplicate?: (id: string) => void;
  /** Ulubiona (klawisz F na kaflu). */
  onToggleFavorite?: (id: string) => void;
  /** Otwiera okno przypomnienia kafla (klawisz R). */
  onOpenReminder?: (id: string) => void;
  /** Otwiera wybór folderu kafla (klawisz M, nowy plan 5.4). */
  onOpenFolder?: (id: string) => void;
  /** Otwiera wybór etykiet kafla (klawisz L). */
  onOpenLabels?: (id: string) => void;
  /** Otwiera edytor notatki (klika kafel). */
  openNote: (id: string) => void;
  /** Przewija kafel do widoku. */
  scrollToNote: (id: string) => void;
  /** Liczba kolumn w tej sekcji — decyduje o skoku dla ↑/↓. */
  colsCount: () => number;
  /** Q5.1: sekcja to kolumna tablicy — ←/→ przechodzą do sąsiedniej kolumny (ta sama pozycja), nie do sąsiedniego kafla. */
  columns?: boolean;
}

interface Section {
  order: number;
  seq: number;
  noteIds: string[];
  handlers: GridNavHandlers;
}

interface NavState {
  focusedId: string | null;
  previewId: string | null;
}

const sections = new Set<Section>();
/** Lista notatek wszystkich sekcji, liczona raz na zmianę sekcji — czyta ją każdy kafel (`useIsGridNavTabStop`). */
let flatCache: string[] | null = null;
let state: NavState = { focusedId: null, previewId: null };
const listeners = new Set<() => void>();
let previewScrollEl: HTMLElement | null = null;
let keyListenerAttached = false;
let seqCounter = 0;

function emit() {
  for (const l of listeners) l();
}

function setState(next: Partial<NavState>) {
  const merged = { ...state, ...next };
  if (merged.focusedId === state.focusedId && merged.previewId === state.previewId) return;
  state = merged;
  emit();
}

function orderedSections(): Section[] {
  return [...sections].sort((a, b) => a.order - b.order || a.seq - b.seq);
}

/** Wszystkie notatki wszystkich sekcji jako jedna lista w kolejności widoku. */
function flatIds(): string[] {
  flatCache ??= orderedSections().flatMap((s) => s.noteIds);
  return flatCache;
}

function sectionOf(id: string): Section | undefined {
  return orderedSections().find((s) => s.noteIds.includes(id));
}

export function registerGridNavSection(order: number, noteIds: string[], handlers: GridNavHandlers): () => void {
  const section: Section = { order, seq: seqCounter++, noteIds, handlers };
  sections.add(section);
  flatCache = null;
  attachKeyListener();
  // Q5.1: pierwszy kafel listy jest punktem `Tab` — po zmianie sekcji kafle pytają o to od nowa.
  queueMicrotask(emit);
  return () => {
    sections.delete(section);
    flatCache = null;
    // Zmiana listy kafli to odrejestrowanie i ponowna rejestracja w jednym commicie Reacta. Sprawdzamy dopiero
    // po mikrozadaniu, żeby nie zdjąć podglądu notatki, która zaraz wraca w tej samej sekcji. Fokus na notatce,
    // której już nie ma, zostawiłby martwy pierścień.
    queueMicrotask(() => {
      const ids = flatIds();
      if (state.focusedId && !ids.includes(state.focusedId)) setState({ focusedId: null });
      if (state.previewId && !ids.includes(state.previewId)) setState({ previewId: null });
    });
    if (sections.size === 0) detachKeyListener();
  };
}

/** Czy któryś kafel ma teraz fokus klawiatury siatki (litery A/P/D działają na nim). */
export function hasGridNavFocus(): boolean {
  return state.focusedId !== null;
}

/** Id kafla z fokusem siatki — odczyt jednorazowy, bez subskrypcji (nie przerysowuje strony). */
export function getGridNavFocusedId(): string | null {
  return state.focusedId;
}

export function setGridNavFocus(id: string | null) {
  setState({ focusedId: id });
}

export function setGridNavPreview(id: string | null) {
  setState({ previewId: id });
}

/** M4.2: otwarcie i zamknięcie podglądu z klawiatury tym samym przejściem co myszą (kafel ↔ czytnik, `Index.tsx`). */
let previewTransitions: { open: (id: string) => void; close: () => void } | null = null;
export function setGridNavPreviewTransitions(t: typeof previewTransitions) {
  previewTransitions = t;
}

export function setGridNavPreviewScrollEl(el: HTMLElement | null) {
  previewScrollEl = el;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/**
 * Selektory: komponent przerysowuje się tylko, gdy zmieni się jego kawałek
 * stanu. Strzałka zmienia fokus — bez nich przerysowywała całą stronę
 * (Index czyta tylko podgląd) i wszystkie kafle (każdy pyta tylko o siebie).
 */
export function useGridNavPreviewId(): string | null {
  const get = () => state.previewId;
  return useSyncExternalStore(subscribe, get, get);
}

export function useIsGridNavFocused(id: string): boolean {
  const get = () => state.focusedId === id;
  return useSyncExternalStore(subscribe, get, get);
}

/**
 * Q5.1 (roving tabindex): w siatce jeden kafel jest punktem `Tab` — ten z fokusem siatki, a bez niego pierwszy.
 * Resztę osiąga się strzałkami. Kafel spoza siatki (np. Tablica, tabela) zostaje zwykłym punktem `Tab`.
 */
export function isGridNavTabStop(id: string): boolean {
  const ids = flatIds();
  if (!ids.includes(id)) return true;
  const f = state.focusedId;
  return f !== null && ids.includes(f) ? f === id : ids[0] === id;
}

export function useIsGridNavTabStop(id: string): boolean {
  const get = () => isGridNavTabStop(id);
  return useSyncExternalStore(subscribe, get, get);
}

/** Atrybut elementu kafla, który przyjmuje fokus klawiatury (treść kafla w `NoteCard`). */
export const GRID_TAB_ATTR = "data-grid-tab";

/** Treść kafla, której klik otwiera notatkę. Sam `.cursor-pointer` trafiał w miniaturę i otwierał podgląd zdjęcia. */
export const noteBody = (wrap: Element | null): HTMLElement | null =>
  wrap?.querySelector<HTMLElement>(`[${GRID_TAB_ATTR}]`) ?? wrap?.querySelector<HTMLElement>(".cursor-pointer") ?? null;

/** Q5.1: strzałka przenosi też fokus przeglądarki, gdy jest on w siatce — inaczej `Tab` wracałby do starego kafla. */
function moveDomFocus(id: string) {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  if (!(active instanceof Element) || !active.closest("[data-note-id-wrap]")) return;
  const wrap = document.querySelector(`[data-note-id-wrap="${CSS.escape(id)}"]`);
  wrap?.querySelector<HTMLElement>(`[${GRID_TAB_ATTR}]`)?.focus({ preventScroll: true });
}

// --- obsługa klawiatury ---

function isTyping() {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  const tag = a.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || a.isContentEditable;
}

function anyDialogOpen() {
  return !!document.querySelector('[role="dialog"][data-state="open"]');
}

function handlePreviewKeys(e: KeyboardEvent, previewId: string) {
  // Skróty z modyfikatorem należą do aplikacji (Ctrl+K — paleta, Alt+←/→ — historia). Bez tego „k” przewijało
  // podgląd także przy Ctrl+K i blokowało paletę przy otwartej notatce (Plan-nowy 2.8).
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape" || e.key === " ") {
    e.preventDefault();
    if (previewTransitions) previewTransitions.close();
    else setGridNavPreview(null);
    return;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const section = sectionOf(previewId);
    setGridNavPreview(null);
    // Kafel musi najpierw wrócić na wierzch po zamknięciu podglądu.
    setTimeout(() => section?.handlers.openNote(previewId), 50);
    return;
  }
  const sc = previewScrollEl;
  if (!sc) return;
  const step = 80;
  switch (e.key) {
    case "ArrowDown":
    case "j": e.preventDefault(); sc.scrollBy({ top: step, behavior: smoothBehavior() }); return;
    case "ArrowUp":
    case "k": e.preventDefault(); sc.scrollBy({ top: -step, behavior: smoothBehavior() }); return;
    case "PageDown": e.preventDefault(); sc.scrollBy({ top: sc.clientHeight * 0.9, behavior: smoothBehavior() }); return;
    case "PageUp": e.preventDefault(); sc.scrollBy({ top: -sc.clientHeight * 0.9, behavior: smoothBehavior() }); return;
    case "Home": e.preventDefault(); sc.scrollTo({ top: 0, behavior: smoothBehavior() }); return;
    case "End": e.preventDefault(); sc.scrollTo({ top: sc.scrollHeight, behavior: smoothBehavior() }); return;
    default: return;
  }
}

export function handleGridNavKey(e: KeyboardEvent) {
  if (e.key === "/" && !isTyping() && !anyDialogOpen()) {
    const input = document.querySelector<HTMLInputElement>("input[data-notes-search]");
    if (input) { e.preventDefault(); input.focus(); input.select(); return; }
  }
  const ids = flatIds();
  if (ids.length === 0) return;
  if (isTyping()) return;

  if (state.previewId) {
    // Okno nad podglądem (galeria obrazów, 5.5) obsłużyło klawisz samo — Esc zamyka tylko je.
    if (e.defaultPrevented) return;
    handlePreviewKeys(e, state.previewId);
    return;
  }
  if (anyDialogOpen()) return;

  const focusedId = state.focusedId;
  const hasFocus = focusedId !== null && ids.includes(focusedId);
  const curIdx = hasFocus ? ids.indexOf(focusedId as string) : 0;
  const section = hasFocus ? sectionOf(focusedId as string) : orderedSections()[0];
  // M2.2: kolumny tylko dla ↑/↓ — `colsCount` czyta `getComputedStyle` siatki, co wymusza przeliczenie stylu
  // dokumentu. Liczone przy każdym klawiszu (też Escape po zamknięciu arkusza) zabierało ~245 ms przy CPU ×4.
  const cols = () => section?.handlers.colsCount() ?? 1;

  let next = curIdx;
  if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && section?.handlers.columns) {
    const target = neighbourColumnId(section, hasFocus ? (focusedId as string) : ids[0], e.key === "ArrowRight" ? 1 : -1);
    e.preventDefault();
    if (!target) return;
    setGridNavFocus(target);
    moveDomFocus(target);
    sectionOf(target)?.handlers.scrollToNote(target);
    return;
  }
  switch (e.key) {
    case "ArrowRight": next = Math.min(ids.length - 1, curIdx + 1); break;
    case "ArrowLeft": next = Math.max(0, curIdx - 1); break;
    case "ArrowDown": next = Math.min(ids.length - 1, curIdx + cols()); break;
    case "ArrowUp": next = Math.max(0, curIdx - cols()); break;
    case "Home": next = 0; break;
    case "End": next = ids.length - 1; break;
    case " ":
      if (hasFocus) {
        e.preventDefault();
        if (previewTransitions) previewTransitions.open(focusedId as string);
        else setGridNavPreview(focusedId);
      }
      return;
    case "Enter":
      if (hasFocus) { e.preventDefault(); section?.handlers.openNote(focusedId as string); }
      return;
    case "Delete":
    case "Backspace":
      if (hasFocus) { e.preventDefault(); section?.handlers.onDelete(focusedId as string); }
      return;
    case "a":
    case "A":
      if (hasFocus && section?.handlers.onArchive) { e.preventDefault(); section.handlers.onArchive(focusedId as string); }
      return;
    case "p":
    case "P":
      if (hasFocus && section?.handlers.onTogglePin) { e.preventDefault(); section.handlers.onTogglePin(focusedId as string); }
      return;
    case "d":
    case "D":
      if (hasFocus && section?.handlers.onDuplicate) { e.preventDefault(); section.handlers.onDuplicate(focusedId as string); }
      return;
    case "r":
    case "R":
      if (hasFocus && section?.handlers.onOpenReminder) { e.preventDefault(); section.handlers.onOpenReminder(focusedId as string); }
      return;
    case "f":
    case "F":
      if (hasFocus && section?.handlers.onToggleFavorite) { e.preventDefault(); section.handlers.onToggleFavorite(focusedId as string); }
      return;
    case "m":
    case "M":
      if (hasFocus && section?.handlers.onOpenFolder) { e.preventDefault(); section.handlers.onOpenFolder(focusedId as string); }
      return;
    case "l":
    case "L":
      if (hasFocus && section?.handlers.onOpenLabels) { e.preventDefault(); section.handlers.onOpenLabels(focusedId as string); }
      return;
    default: return;
  }
  e.preventDefault();
  const nextId = ids[next];
  setGridNavFocus(nextId);
  moveDomFocus(nextId);
  sectionOf(nextId)?.handlers.scrollToNote(nextId);
}

/** Kafel na tej samej pozycji w najbliższej niepustej kolumnie w kierunku `dir` (krótsza kolumna — ostatni kafel). */
function neighbourColumnId(section: Section, id: string, dir: 1 | -1): string | null {
  const cols = orderedSections();
  const row = section.noteIds.indexOf(id);
  for (let i = cols.indexOf(section) + dir; i >= 0 && i < cols.length; i += dir) {
    const ids = cols[i].noteIds;
    if (ids.length) return ids[Math.min(Math.max(row, 0), ids.length - 1)];
  }
  return null;
}

/**
 * Kliknięcie poza kaflem zdejmuje fokus siatki. Bez tego pierścień (a z nim
 * blokada skrótów „g” + litera i A/P/D) zostawał na kaflu po każdym kliknięciu
 * w notatkę aż do przeładowania strony.
 */
export function handleGridNavPointerDown(e: Pick<Event, "target">) {
  if (state.focusedId === null) return;
  const target = e.target;
  if (target instanceof Element && target.closest("[data-note-id-wrap]")) return;
  setState({ focusedId: null });
}

function attachKeyListener() {
  if (keyListenerAttached || typeof window === "undefined") return;
  window.addEventListener("keydown", handleGridNavKey);
  window.addEventListener("pointerdown", handleGridNavPointerDown, true);
  keyListenerAttached = true;
}

function detachKeyListener() {
  if (!keyListenerAttached || typeof window === "undefined") return;
  window.removeEventListener("keydown", handleGridNavKey);
  window.removeEventListener("pointerdown", handleGridNavPointerDown, true);
  keyListenerAttached = false;
}

/** Tylko dla testów — czyści globalny stan między przypadkami. */
export function __resetGridNavForTests() {
  sections.clear();
  flatCache = null;
  state = { focusedId: null, previewId: null };
  previewScrollEl = null;
  seqCounter = 0;
  detachKeyListener();
}
