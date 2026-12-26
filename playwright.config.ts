import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Dni, terminy i Grafik liczą się w czasie lokalnym. Strefa jest stała (jak w vitest.config.ts), bo CI działa w UTC:
// tu dla kodu testu w Node, a `timezoneId` niżej dla strony w przeglądarce.
const TIME_ZONE = "Europe/Warsaw";
process.env.TZ = TIME_ZONE;

// Runs against the real production build (`vite build` + `vite preview`), not
// the dev server: the service worker is disabled in dev (`devOptions.enabled:
// false` in vite.config.ts), so PWA-specific specs (e2e/pwa.spec.ts) need the
// actual generated sw.js to test against.
export default defineConfig({
  testDir: "./e2e",
  // Jedna instancja `vite preview` obsługuje wszystkie testy; wiele workerów lokalnie
  // bywało niestabilne (timeouty goto). Domyślnie 1; `PW_WORKERS=3 npm run test:e2e` przyspiesza przebieg.
  workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : 1,
  // Przerywa, gdy dist/ jest starszy niż źródła (reuseExistingServer pomija build).
  globalSetup: "./e2e/global-setup.ts",
  forbidOnly: !!process.env.CI,
  // Zrzuty wyglądu (@visual, e2e/visual.spec.ts) idą osobną konfiguracją: `npm run test:visual`.
  grepInvert: /@visual/,
  retries: process.env.CI ? 1 : 0,
  // Pierwszy `goto` w `beforeEach` na obciążonym przebiegu bywa powyżej 30 s (domyślny limit testu); 60 s zamiast ponowień.
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4173",
    timezoneId: TIME_ZONE,
    trace: "on-first-retry",
    // `PW_NO_SW=1`: przebieg lokalny bez service workera, więc testy nie pobierają za każdym razem całego precache
    // (przy kilku workerach połączenia lokalne potrafią się zatkać). Pliki testujące sw puszczaj bez tej zmiennej.
    serviceWorkers: process.env.PW_NO_SW ? "block" : "allow",
  },
  webServer: [
    {
      command: "npm run build && npm run preview -- --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    // Prawdziwy przekaźnik synchronizacji (e2e/relay-sync.spec.ts). Wymaga `npm install` w relay-server/.
    {
      command: "node server.js",
      cwd: "relay-server",
      url: "http://127.0.0.1:4466/health",
      env: { PORT: "4466", DATA_DIR: join(tmpdir(), "notki-e2e-relay") },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Ten sam zestaw testów edytora z włączoną flagą `cmEditor` (CodeMirror 6, plan rozbudowy Faza 1a).
    {
      name: "chromium-cm",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/fixtures/cm-on.storage.json" },
      testMatch: /(editing|editor-keys|slash-menu|wikilinks|mentions|live-text|checklist|editor-cm|extract-note)\.spec\.ts/,
    },
    // Prawdziwe telefony: silnik WebKit (Safari na iOS) i Chrome na Androidzie. Tylko testy
    // oznaczone @mobile — reszta zakłada układ komputera. `npm run test:e2e:mobile`.
    // Service worker zablokowany: WebKit w Playwright przenosi go między kontekstami i od
    // drugiego testu pokazuje dymek „nowa wersja”, który zasłania przyciski. SW sprawdza pwa.spec.
    { name: "iphone-14", use: { ...devices["iPhone 14"], serviceWorkers: "block" }, grep: /@mobile/ },
    { name: "pixel-7", use: { ...devices["Pixel 7"], serviceWorkers: "block" }, grep: /@mobile/ },
  ],
});
