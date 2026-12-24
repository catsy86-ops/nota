import type { View } from "@/lib/types/view";
import { parseViewRoute } from "@/lib/viewRoute";

/**
 * Pomiar wydajności na urządzeniu (plan B0.4, od 5.1 cała aplikacja). Bez sieci i bez treści: tylko czasy i nazwy widoków
 * (nigdy adres, bo zawiera nazwy folderów i etykiet). Wynik trafia do raportu diagnostycznego.
 * - Interakcje (`event`): czas reakcji na stuknięcie albo klawisz → p75 jak w INP, razem i dla widoku, w którym się zaczęły.
 * - Pierwszy ekran (`largest-contentful-paint`) i przesunięcia układu (`layout-shift`, jak w CLS).
 * - Długie klatki (`long-animation-frame`): ile było, jak długa najgorsza.
 * - Odcinki (`measureSpan`): np. otwarcie karty budowy do pierwszej klatki.
 * Obserwatory włączają się raz: w bezczynności po starcie (`viewPreload.ts`) albo przy wejściu w Pracę. `buffered` dokłada
 * wpisy sprzed włączenia.
 */

const MAX_SAMPLES = 200;
/** Jak w CLS: okno przesunięć zamyka sekunda przerwy albo 5 s od początku. */
const SHIFT_GAP_MS = 1000;
const SHIFT_WINDOW_MS = 5000;

interface Interaction { view: View; duration: number }
/** Klucz = `interactionId`: jedno stuknięcie daje kilka wpisów (pointerdown, pointerup, click), liczy się najdłuższy. */
const interactions = new Map<number, Interaction>();
/** Widok w chwili dotknięcia: wpis pomiaru przychodzi później, gdy adres może już być inny. */
const inputs: { at: number; view: View }[] = [];
const frames: number[] = [];
const spans = new Map<string, number[]>();
let lcp: number | null = null;
let cls = 0;
let shiftWindow = { start: 0, last: 0, sum: 0 };
let started = false;

function push(list: number[], v: number) {
  list.push(Math.round(v));
  if (list.length > MAX_SAMPLES) list.shift();
}

/** Percentyl metodą najbliższej pozycji; `null` dla pustej listy. */
export function percentile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

const currentView = (): View => parseViewRoute(window.location.pathname, "").view;

/** Zapamiętuje widok w chwili dotknięcia (`at` = `event.timeStamp`, ta sama oś co `startTime` wpisu). */
export function recordInput(at: number, view: View): void {
  inputs.push({ at, view });
  if (inputs.length > MAX_SAMPLES) inputs.shift();
}

export function recordInteraction(id: number, startTime: number, duration: number): void {
  const known = interactions.get(id);
  if (known) {
    known.duration = Math.max(known.duration, Math.round(duration));
    return;
  }
  // Ostatnie dotknięcie nie późniejsze niż wpis; interakcja sprzed włączenia pomiaru dostaje bieżący widok.
  const view = inputs.findLast((i) => i.at <= startTime)?.view ?? currentView();
  interactions.set(id, { view, duration: Math.round(duration) });
  if (interactions.size > MAX_SAMPLES) interactions.delete(interactions.keys().next().value!);
}

export function recordShift(startTime: number, value: number): void {
  const w = shiftWindow;
  if (w.sum > 0 && startTime - w.last < SHIFT_GAP_MS && startTime - w.start < SHIFT_WINDOW_MS) {
    w.last = startTime;
    w.sum += value;
  } else {
    shiftWindow = { start: startTime, last: startTime, sum: value };
  }
  cls = Math.max(cls, shiftWindow.sum);
}

function observe(type: string, onEntry: (e: PerformanceEntry) => void, extra: Record<string, unknown> = {}) {
  try {
    if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
    new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
  } catch {
    /* przeglądarka bez tego typu wpisów */
  }
}

/** Włącza obserwatory (raz). Bezpieczne tam, gdzie nie ma `PerformanceObserver` (testy, stare przeglądarki). */
export function startPerfProbe(): void {
  if (started || typeof PerformanceObserver === "undefined") return;
  started = true;
  const onInput = (e: Event) => recordInput(e.timeStamp, currentView());
  window.addEventListener("pointerdown", onInput, { capture: true, passive: true });
  window.addEventListener("keydown", onInput, { capture: true, passive: true });
  observe("event", (e) => {
    // Tylko prawdziwe interakcje (stuknięcie, klawisz); `interactionId` ma każde z nich.
    const id = (e as PerformanceEntry & { interactionId?: number }).interactionId;
    if (id) recordInteraction(id, e.startTime, e.duration);
  }, { durationThreshold: 16 });
  observe("largest-contentful-paint", (e) => { lcp = Math.round(e.startTime); });
  observe("layout-shift", (e) => {
    const shift = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
    if (!shift.hadRecentInput) recordShift(shift.startTime, shift.value);
  });
  observe("long-animation-frame", (e) => push(frames, e.duration));
}

/** Zaczyna odcinek; wywołanie zwróconej funkcji kończy go po najbliższej klatce. */
export function measureSpan(name: string): () => void {
  const t0 = performance.now();
  return () => {
    const end = () => {
      const list = spans.get(name) ?? [];
      push(list, performance.now() - t0);
      spans.set(name, list);
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(end));
    else end();
  };
}

export function perfReportLines(): string[] {
  const fmt = (v: number | null) => (v == null ? "brak" : `${v} ms`);
  const all = [...interactions.values()];
  const durations = all.map((i) => i.duration);
  const byView = new Map<View, number[]>();
  for (const { view, duration } of all) byView.set(view, [...(byView.get(view) ?? []), duration]);
  const lines = [
    `reakcja na stuknięcie (${all.length} prób): p75 ${fmt(percentile(durations, 75))}, najgorsza ${fmt(percentile(durations, 100))}`,
    ...[...byView].sort(([a], [b]) => a.localeCompare(b)).map(([view, list]) =>
      `  widok ${view} (${list.length}): p75 ${fmt(percentile(list, 75))}, najgorsza ${fmt(percentile(list, 100))}`),
    `pierwszy ekran (LCP): ${fmt(lcp)}`,
    `przesunięcia układu (CLS): ${cls.toFixed(3)}`,
    `długie klatki (${frames.length}): najgorsza ${fmt(percentile(frames, 100))}`,
  ];
  for (const [name, list] of [...spans].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`${name} (${list.length}): mediana ${fmt(percentile(list, 50))}, p75 ${fmt(percentile(list, 75))}`);
  }
  return lines;
}

export function resetPerfForTests(): void {
  interactions.clear();
  inputs.length = 0;
  frames.length = 0;
  spans.clear();
  lcp = null;
  cls = 0;
  shiftWindow = { start: 0, last: 0, sum: 0 };
}
