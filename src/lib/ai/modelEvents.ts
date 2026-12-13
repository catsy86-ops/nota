import { IDB } from "@/lib/storage/names";

/**
 * Faza 9: nazwy bez zależności poza `storage/names.ts` (sam bez importów) — do użycia w paczce startowej (`MeaningHost`, `ErrorBoundary`) bez ładowania
 * modułów AI (`model.ts` ciągnie adres silnika WASM).
 */

/** Zdarzenie na `window` po pobraniu albo usunięciu modelu — host i Ustawienia sprawdzają wtedy stan od nowa. */
export const AI_MODEL_EVENT = "notki:ai-model";

/** Baza osadzeń (Worker). Zmiana modelu albo sposobu liczenia = nowy `MODEL_TAG`, nie nowa baza. */
export const EMBED_DB = IDB.embeddings;

/** Przedrostek nazw Cache Storage z plikami modelu (`MODEL_CACHE` i dawne po zmianie rewizji). */
export const AI_CACHE_PREFIX = "notki-ai-";

/** Czy na urządzeniu leży baza osadzeń — bez jej otwierania i tworzenia. */
export async function hasEmbeddings(): Promise<boolean> {
  if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return false;
  try { return (await indexedDB.databases()).some((d) => d.name === EMBED_DB); } catch { return false; }
}
