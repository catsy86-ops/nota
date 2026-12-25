/**
 * Jedyne miejsce rejestracji service workera aplikacji.
 * Nigdy nie rejestruje w dev ani w iframe (`?sw=off` też wyłącza).
 */
import { isNativeShell } from "@/lib/native/platform";
import { hasUnsavedWork } from "@/lib/saveStatus";
import { SIGNALS } from "@/lib/storage/names";
import { AUTO_UPDATE_CHECK_MS, getAutoUpdate, idleFor, mayReloadAfterSwap, shouldAutoApply, trackActivity, updateHeld } from "@/lib/autoUpdate";
import { overlayDepth } from "@/lib/overlayHistory";

const SW_URL = "/sw.js";

/** Co tyle sprawdzamy, czy jest nowa wersja, gdy karta stoi otwarta. */
export const UPDATE_CHECK_MS = 60 * 60_000;

async function unregisterAppSW() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(
      regs
        .filter((r) => {
          const url = r.active?.scriptURL || r.installing?.scriptURL || r.waiting?.scriptURL || "";
          return url.endsWith(SW_URL);
        })
        .map((r) => r.unregister()),
    );
  } catch {
    /* noop */
  }
}

/** Pamięci z samymi plikami aplikacji (`vite.config.ts`, `runtimeCaching`). Skrzynka udostępnień i znaczniki powiadomień zostają. */
const APP_FILE_CACHES = new Set(["ocr-engine", "mermaid-engine", "pdf-fonts", "skin-fonts", "html-navigations", "static-assets", "media-assets"]);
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

/**
 * Dispatched on window when a new service worker is installed and waiting
 * to activate. The app should ask the user before reloading, since an
 * unsaved edit could be sitting in memory (data itself is safe in
 * IndexedDB regardless).
 */
export const SW_UPDATE_EVENT = SIGNALS.swUpdateAvailable;

let reloadingAfterUpdate = false;

/**
 * Stan workera dla okna „O aplikacji” (nowy plan 5.7). `off` — bez workera (tryb deweloperski,
 * ramka, `?sw=off`, stara przeglądarka); `ready` — aplikacja działa offline; `update` — nowa
 * wersja czeka na odświeżenie.
 */
export type SwState = "off" | "starting" | "ready" | "update";
interface SwInfo { state: SwState; registration: ServiceWorkerRegistration | null }

let swInfo: SwInfo = { state: "off", registration: null };
const swListeners = new Set<() => void>();
function setSwInfo(next: SwInfo) {
  swInfo = next;
  swListeners.forEach((l) => l());
}
export const getSwInfo = (): SwInfo => swInfo;
export function subscribeSwInfo(listener: () => void): () => void {
  swListeners.add(listener);
  return () => swListeners.delete(listener);
}

/** Ręczne „Sprawdź aktualizację”: `update` — nowa wersja czeka; `current` — to najnowsza; `offline` — nie udało się sprawdzić. */
export async function checkForSwUpdate(): Promise<"off" | "update" | "current" | "offline"> {
  const reg = swInfo.registration;
  if (!reg) return "off";
  if (swapped) return "update";
  try { await reg.update(); } catch { return "offline"; }
  // Nowy worker najpierw się instaluje; dajemy mu chwilę, zanim powiemy „to najnowsza”.
  for (let i = 0; i < 20 && reg.installing; i++) await new Promise((r) => setTimeout(r, 150));
  if (reg.waiting) { setSwInfo({ state: "update", registration: reg }); return "update"; }
  return "current";
}

/**
 * Przycisk „Odśwież aktualizacje” w Ustawieniach: sprawdza i — gdy jest nowa wersja — od razu ją instaluje (strona
 * się przeładuje). Z niezapisaną pracą nie przeładowuje: `unsaved`, wersja czeka i wejdzie po zapisie.
 */
export async function refreshToLatest(): Promise<"off" | "current" | "offline" | "unsaved" | "applying"> {
  const r = swInfo.registration?.waiting || swapped ? "update" : await checkForSwUpdate();
  if (r !== "update") return r;
  if (hasUnsavedWork()) return "unsaved";
  applyServiceWorkerUpdate(swInfo.registration!);
  return "applying";
}

/** Podmianę wersji zaczęła ta karta — przeładowuje się od razu; inna karta czeka, aż nic w niej nie trwa. */
let appliedHere = false;
/** Nową wersję włączyła inna karta, a ta działa jeszcze na starej: `waiting` jest już puste, zostaje samo przeładowanie. */
let swapped = false;
function reloadToNew() {
  if (reloadingAfterUpdate) return;
  reloadingAfterUpdate = true;
  window.location.reload();
}

/** Tell the waiting worker to take over. Reloads once it does. */
export function applyServiceWorkerUpdate(registration: ServiceWorkerRegistration) {
  const waiting = registration.waiting;
  if (!waiting && swapped) { reloadToNew(); return; }
  if (!waiting) return;
  appliedHere = true;
  waiting.postMessage({ type: "SKIP_WAITING" });
}

function watchForUpdates(registration: ServiceWorkerRegistration, hadControllerAtLoad: boolean) {
  const notifyIfWaiting = () => {
    setSwInfo({ state: registration.waiting || swapped ? "update" : registration.active ? "ready" : "starting", registration });
    if (registration.waiting) {
      window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: registration }));
    }
  };
  notifyIfWaiting();

  registration.addEventListener("updatefound", () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener("statechange", () => {
      if (installing.state === "activated" && !registration.waiting) setSwInfo({ state: "ready", registration });
      // Pierwsza instalacja (gotowość offline) przechodzi po cichu — to był
      // kolejny dymek w chwili, gdy ktoś dopiero poznaje aplikację.
      if (installing.state === "installed" && navigator.serviceWorker.controller) {
        notifyIfWaiting();
      }
    });
  });

  // Auto-aktualizacja (`autoUpdate.ts`): oczekująca wersja podmienia się sama, gdy użytkownik wychodzi z aplikacji
  // albo od minuty niczego nie dotyka — i tylko bez niezapisanych zmian, otwartego okna, wyboru pliku i nagrywania. Wyłączona: dymek i przycisk w Ustawieniach.
  trackActivity();
  const tryAutoApply = () => {
    const now = { unsaved: hasUnsavedWork(), busy: overlayDepth() > 0 || updateHeld(), hidden: document.visibilityState === "hidden", idleMs: idleFor() };
    if (swapped) { if (mayReloadAfterSwap(now)) reloadToNew(); return; }
    if (shouldAutoApply({ ...now, auto: getAutoUpdate(), waiting: !!registration.waiting })) applyServiceWorkerUpdate(registration);
  };
  document.addEventListener("visibilitychange", tryAutoApply);
  setInterval(tryAutoApply, 15_000);

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Pierwsze wejście: strona startuje bez kontrolera, a `clientsClaim: true`
    // sprawia, że świeżo aktywowany worker ją przejmuje — `controllerchange`
    // leci więc także wtedy, gdy NIC się nie zaktualizowało. Przeładowanie
    // w tym momencie wyrzucałoby użytkownika z aplikacji sekundę po wejściu.
    // Reload ma sens wyłącznie przy podmianie workera, który już nas
    // kontrolował, czyli przy prawdziwej aktualizacji.
    if (!hadControllerAtLoad) return;
    if (appliedHere) { reloadToNew(); return; }
    swapped = true;
    setSwInfo({ state: "update", registration });
    tryAutoApply();
    if (reloadingAfterUpdate) return;
    // Pliki starej wersji znikają z pamięci podręcznej, więc funkcja jeszcze nieotwarta w tej karcie może się nie wczytać.
    // Dymek z „Odśwież teraz” jest od razu i wraca po takim błędzie.
    const offer = () => window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: registration }));
    offer();
    window.addEventListener("vite:preloadError", offer);
  });
}

export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const inIframe = window.self !== window.top;
  const swOff = new URLSearchParams(window.location.search).get("sw") === "off";

  // APK: pliki są w paczce aplikacji, a nowa wersja to nowy APK — worker tylko trzymałby stare.
  if (!import.meta.env.PROD || inIframe || swOff || isNativeShell()) {
    void unregisterAppSW();
    return;
  }

  // Zapamiętane przed rejestracją: po niej kontroler może się już pojawić.
  const hadControllerAtLoad = !!navigator.serviceWorker.controller;

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(SW_URL, { scope: "/" })
      .then((registration) => {
        watchForUpdates(registration, hadControllerAtLoad);
        // Zainstalowana PWA bywa tygodniami „w tle”: po powrocie do aplikacji sprawdź nową wersję (co ≥30 min),
        // a gdy karta stoi otwarta, co godzinę. `update()` offline się nie udaje — to nic nie szkodzi.
        const checkForUpdate = () => { registration.update().catch(() => { /* offline */ }); };
        let lastCheck = Date.now();
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible" || Date.now() - lastCheck < 30 * 60_000) return;
          lastCheck = Date.now();
          checkForUpdate();
        });
        // Z auto-aktualizacją co 30 min, bez niej co godzinę.
        let lastTick = Date.now();
        setInterval(() => {
          if (!getAutoUpdate() && Date.now() - lastTick < UPDATE_CHECK_MS - 1000) return;
          lastTick = Date.now();
          checkForUpdate();
        }, AUTO_UPDATE_CHECK_MS);
      })
      .catch(() => {
        /* noop */
      });
  });
}
