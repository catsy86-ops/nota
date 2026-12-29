import { toast } from "@/lib/notify";
import { APP_VERSION } from "@/content/changelog";
import { getAutoUpdate } from "@/lib/autoUpdate";
import { logDiag } from "@/lib/diagnostics";
import { endpointFetch } from "@/lib/net/endpoints";
import { apkStore as store, isNewer } from "./apkNews";
import { APK_LATEST_API, APK_URL, DESKTOP_FILE, DESKTOP_URL } from "./apkRelease";
import { isDesktopShell } from "./platform";

/**
 * Nowy APK albo plik na komputer: aplikacja z pliku nie aktualizuje się sama, więc raz dziennie pyta GitHuba o numer najnowszego wydania
 * i mówi o nim raz (dymek z „Pobierz”); potem zostaje kropka na „Więcej” i linijka w Aktualizacjach (`useNewApk`). Ręcznie: Ustawienia → Aktualizacje. Moduł wczytywany tylko w powłoce.
 */
const DAY_MS = 24 * 3600_000;
/** Po nieudanej próbie: GitHub przyjmuje 60 pytań na godzinę z jednego adresu, wspólnego dla wielu telefonów w sieci. */
const RETRY_MS = 3600_000;

/** Numer nowszego wydania, `current` albo `offline` (brak sieci, limit zapytań, nieoczekiwana odpowiedź). */
export async function checkApk(): Promise<{ newer: string } | "current" | "offline"> {
  try {
    const res = await endpointFetch(APK_LATEST_API, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const release = await res.json() as { tag_name?: unknown; assets?: { name?: unknown }[] };
    const tag = /^v(\d{1,4}(?:\.\d{1,4}){1,3})$/.exec(String(release.tag_name))?.[1];
    if (!tag) throw new Error("nieznany numer wydania");
    // Wydanie bez pliku na komputer (np. sam APK): nie ma czego pobrać, więc nie mówimy o nowej wersji.
    const forUs = !isDesktopShell() || (Array.isArray(release.assets) && release.assets.some((a) => a?.name === DESKTOP_FILE));
    if (!forUs) { store.set({ ...store.get(), at: Date.now() }); return "current"; }
    store.set({ ...store.get(), at: Date.now(), latest: tag });
    return isNewer(tag, APP_VERSION) ? { newer: tag } : "current";
  } catch (e) {
    logDiag("info", "apk", "nie udało się sprawdzić nowej wersji", e);
    return "offline";
  }
}

/** Adres spoza aplikacji powłoka otwiera w przeglądarce — tam plik się pobiera i daje zainstalować. */
export function downloadApk(): void {
  window.open(isDesktopShell() ? DESKTOP_URL : APK_URL, "_blank", "noopener");
}

export function tellNewApk(version: string): void {
  store.set({ ...store.get(), told: version });
  toast("Jest nowa wersja aplikacji", {
    id: "apk-update",
    description: `Wersja ${version}. Pobierz plik i zainstaluj, dane zostają.`,
    duration: 15_000,
    action: { label: "Pobierz", onClick: downloadApk },
  });
}

let triedAt = -Infinity;

/** Przy starcie i powrocie do aplikacji, najwyżej raz na dobę. */
async function daily(): Promise<void> {
  if (document.visibilityState !== "visible" || !getAutoUpdate() || !navigator.onLine) return;
  const since = Date.now() - store.get().at;
  if (since >= 0 && since < DAY_MS) return;
  if (performance.now() - triedAt < RETRY_MS) return;
  triedAt = performance.now();
  const r = await checkApk();
  if (typeof r === "object" && r.newer !== store.get().told) tellNewApk(r.newer);
}

export function startApkUpdates(): void {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void daily().finally(() => { running = false; });
  };
  run();
  document.addEventListener("visibilitychange", run);
}
