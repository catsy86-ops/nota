import { unregisterAppSW } from "@/lib/registerSW";

/** Pamięci z samymi plikami aplikacji (`vite.config.ts`, `runtimeCaching`). Skrzynka udostępnień i znaczniki powiadomień zostają. */
const APP_FILE_CACHES = new Set(["work-files", "work-ready", "ocr-engine", "mermaid-engine", "pdf-fonts", "skin-fonts", "html-navigations", "static-assets", "media-assets"]);
const isAppFileCache = (name: string) => APP_FILE_CACHES.has(name) || name.startsWith("workbox-precache");

/**
 * S6.2: wyłącznik awaryjny po wadliwym wdrożeniu. Wyrejestrowuje workera i kasuje pliki aplikacji,
 * a dane (IndexedDB, localStorage, skrzynka udostępnień) zostawia. Następne wczytanie pobiera wszystko z sieci.
 */
export async function resetAppFiles(cacheStorage: CacheStorage | undefined = globalThis.caches): Promise<number> {
  await unregisterAppSW();
  if (!cacheStorage) return 0;
  const names = (await cacheStorage.keys()).filter(isAppFileCache);
  await Promise.allSettled(names.map((n) => cacheStorage.delete(n)));
  return names.length;
}
