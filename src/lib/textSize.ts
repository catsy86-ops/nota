import { createPersistedStore } from "@/lib/persistedStore";
import { APPEARANCE } from "@/lib/storage/names";
import { IS_TOUCH } from "@/lib/platform";

/**
 * Rozmiar tekstu całej aplikacji (Ustawienia → Wygląd → „Rozmiar tekstu”, polecenia w palecie).
 *
 * Wszystko w aplikacji jest w `rem`, więc skala idzie przez korzeń `html`: tekst, przyciski
 * i odstępy rosną razem, a układ się przelicza. Zmienna `--text-scale` mnoży rozmiar bazowy
 * (`text-size.css`) i tryb budowy (`site.css`), więc oba się składają, zamiast nadpisywać.
 *
 * Przechowujemy indeks kroku (0–4), nie procent — zmiana skali w przyszłości nie zmienia zapisu.
 *
 * Domyślny krok zależy od urządzenia (DW-6): na ekranie dotykowym 112,5 % („Większy”), na komputerze 100 %.
 * Domyślny nie trafia do zapisu, więc kto wybrał rozmiar ręcznie, ma swój — także 100 % na telefonie.
 */

export const TEXT_SIZE_STEPS = [90, 100, 112.5, 125, 140] as const;
export const DEFAULT_TEXT_SIZE_STEP = 1;
/** Krok domyślny na ekranie dotykowym (`pointer: coarse`) — 112,5 %. */
export const TOUCH_TEXT_SIZE_STEP = 2;

/** Domyślny krok tego urządzenia: dotyk → 112,5 %, reszta → 100 %. */
export function defaultTextSizeStep(touch: boolean = IS_TOUCH): number {
  return touch ? TOUCH_TEXT_SIZE_STEP : DEFAULT_TEXT_SIZE_STEP;
}
const LAST = TEXT_SIZE_STEPS.length - 1;

/** 100 % to „Zwykły”, nie „Domyślny”: domyślny zależy od urządzenia (`defaultTextSizeStep`). */
export const TEXT_SIZE_LABELS = ["Mniejszy", "Zwykły", "Większy", "Duży", "Bardzo duży"] as const;

/** Indeks kroku z zapisu; cokolwiek innego (liczba spoza zakresu, tekst, `null`) wraca do `fallback`. */
export function cleanTextSizeStep(v: unknown, fallback: number = DEFAULT_TEXT_SIZE_STEP): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LAST ? v : fallback;
}

/** Krok po zmianie o `delta`, przycięty do zakresu (bez zawijania). */
export function nextTextSizeStep(step: number, delta: number): number {
  return Math.min(LAST, Math.max(0, step + delta));
}

/** Skala jako mnożnik (1 = 100 %) dla zmiennej CSS. */
export function textScale(step: number): number {
  return TEXT_SIZE_STEPS[cleanTextSizeStep(step)] / 100;
}

function applyToDom(step: number) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const clean = cleanTextSizeStep(step);
  root.style.setProperty("--text-scale", String(textScale(clean)));
  root.dataset.textSize = String(clean);
}

const deviceDefault = defaultTextSizeStep();

const store = createPersistedStore<number>(APPEARANCE.textSize, deviceDefault, {
  merge: (defaults, stored) => cleanTextSizeStep(stored, defaults),
  onChange: applyToDom,
});

applyToDom(store.get());

export const useTextSizeStep = () => store.use();
export const changeTextSize = (delta: number) => store.set(nextTextSizeStep(store.get(), delta));
/** Domyślny krok tego urządzenia — „Przywróć” i polecenie z palety wracają do niego. */
export const deviceTextSizeStep = () => deviceDefault;
export const resetTextSize = () => store.set(deviceDefault);
