import { detectLines, type DetectedPolyline, type DetectOptions } from "@/lib/plans/detect/lines";
import { pixelDiff } from "@/lib/plans/compare";
import { createRpcClient, workerTransport, type RpcClient } from "@/workers/rpc";
import type { PlanDetectHandlers } from "@/workers/planDetectHandlers";

let client: RpcClient<PlanDetectHandlers> | null = null;

function getClient(): RpcClient<PlanDetectHandlers> {
  client ??= createRpcClient<PlanDetectHandlers>(
    () => workerTransport(new Worker(new URL("./planDetect.worker.ts", import.meta.url), { type: "module" })),
    // Bezczynny Worker zwalniamy po chwili (pamięć telefonu); następne wykrywanie otworzy go od nowa.
    { idleMs: 20_000 },
  );
  return client;
}

/** Najdłużej liczy worker; potem jest zamykany (przegląd D1 — bez zawieszonego workera). */
const DETECT_TIMEOUT_MS = 30_000;
/** W wątku UI liczymy tylko małe obrazy (gdy Worker się nie uruchomi) — duże zamroziłyby aplikację. */
const MAIN_THREAD_PIXELS_MAX = 1_000_000;

/** Przerywa liczenie: zamyka worker (następne wywołanie otworzy nowy). */
/**
 * Zamyka Worker; oczekujące wywołanie kończy się błędem `reason` — „Przerwano…” przy „Anuluj”, limit czasu przy nim.
 * Bez przyczyny odrzucenie brzmiałoby „Worker zamknięty” i `detectInWorker` uznałby je za nieudany start (Fala 0, przegląd).
 */
export function cancelDetect(reason: Error = new Error("Przerwano wyszukiwanie.")): void {
  client?.dispose(reason);
  client = null;
}

/** Różnica pikseli wersji planu (P7) w Workerze; bez Workerów — w wątku. */
export async function diffInWorker(current: Uint8ClampedArray, other: Uint8ClampedArray): Promise<Uint8ClampedArray> {
  if (typeof Worker === "undefined") return pixelDiff(current, other);
  try {
    return await getClient().call("diff", current, other);
  } catch {
    return pixelDiff(current, other);
  }
}

/** Propozycje tras w Workerze; bez Workerów (jsdom) albo gdy się nie uruchomi — w wątku, ale tylko mały obraz. */
export async function detectInWorker(rgba: Uint8ClampedArray, w: number, h: number, opts: DetectOptions): Promise<DetectedPolyline[]> {
  if (typeof Worker === "undefined") return detectLines(rgba, w, h, opts);
  const pending = getClient().call("detect", rgba, w, h, opts);
  const timer = setTimeout(() => cancelDetect(new Error("Wyszukiwanie trwało za długo — zmniejsz tolerancję.")), DETECT_TIMEOUT_MS);
  try {
    return await pending;
  } catch (e) {
    const msg = (e as Error).message ?? "";
    // Błąd z algorytmu albo limit czasu — przekazujemy dalej; nieudany start Workera — w wątku, jeśli obraz mały.
    if (/Za dużo linii|za długo|Przerwano/.test(msg) || w * h > MAIN_THREAD_PIXELS_MAX) throw e;
    return detectLines(rgba, w, h, opts);
  } finally {
    clearTimeout(timer);
  }
}
