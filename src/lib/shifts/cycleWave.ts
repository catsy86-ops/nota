import { useSyncExternalStore } from "react";

/**
 * Fala pieczątek po nałożeniu cyklu (5.6): dni dostają kolejne opóźnienia, żeby cykl
 * „wpadał” w kratkę po kolei, a nie naraz. Pusta po chwili, więc zwykłe kliknięcie nie czeka.
 * Całość trwa najwyżej 320 ms (3.9): ostatni dzień rusza po `SPREAD_MS`, a jego pieczątka gra `--dur-fast`.
 */
const SPREAD_MS = 170;
const HOLD_MS = 600;
let wave = new Map<string, number>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

const emit = () => listeners.forEach((l) => l());

/** Ustawia falę dla dni w kolejności (posortowane daty). */
export function setCycleWave(keys: string[]): void {
  wave = new Map(keys.map((k, i) => [k, i]));
  emit();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { wave = new Map(); timer = null; emit(); }, HOLD_MS);
}

/** Opóźnienia (ms) dni z fali, które widać: cykl bywa na rok, a fala ma się zmieścić w oglądanym miesiącu. */
export function waveDelays(visible: readonly string[], current: ReadonlyMap<string, number>): Map<string, number> {
  const hit = visible.filter((k) => current.has(k)).sort((a, b) => current.get(a)! - current.get(b)!);
  return new Map(hit.map((k, i) => [k, Math.round((i / Math.max(1, hit.length - 1)) * SPREAD_MS)]));
}

/** Bieżąca fala (do testów i do `useCycleWave`). */
export const getCycleWave = (): ReadonlyMap<string, number> => wave;

function subscribeCycleWave(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Dzień → indeks w fali (tylko dla dni z właśnie nałożonego cyklu). */
export const useCycleWave = (): ReadonlyMap<string, number> => useSyncExternalStore(subscribeCycleWave, () => wave);
