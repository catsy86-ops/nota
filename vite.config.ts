import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { aliases } from "./vite.aliases";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "child_process";
import { readFileSync } from "fs";

// Identyfikator builda do raportu diagnostycznego: commit + data budowania.
function buildId(): string {
  let sha = "nogit";
  try { sha = execSync("git rev-parse --short HEAD").toString().trim(); } catch { /* poza repo */ }
  return `${sha} ${new Date().toISOString().slice(0, 16)}`;
}

// Preload fontu tekstu (podzbiory łacińskie — polski siedzi w latin-ext): bez tego przeglądarka
// odkrywa woff2 dopiero po sparsowaniu CSS, a tekst do tego czasu jest w foncie zastępczym.
function preloadTextFont(): Plugin {
  return {
    name: "preload-text-font",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        if (!ctx.bundle) return;
        return Object.keys(ctx.bundle)
          .filter((f) => /plus-jakarta-sans-latin(-ext)?-wght-normal-[\w-]+\.woff2$/.test(f))
          .map((f) => ({ tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${f}`, crossorigin: "" }, injectTo: "head" as const }));
      },
    },
  };
}

// Nagłówki bezpieczeństwa hostingu (vercel.json, reguła "/(.*)") także w `vite preview`: e2e biegnie na buildzie
// pod egzekwowanym CSP (Plan-nowy 1.11). Lokalny przekaźnik e2e (http://127.0.0.1:4466) jest po `http:`/`ws:`, których
// produkcja nie potrzebuje (strona po https łączy się tylko przez https:/wss:), więc dochodzą tylko tutaj.
function previewSecurityHeaders(): Record<string, string> {
  const vercel = JSON.parse(readFileSync(path.resolve(__dirname, "vercel.json"), "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const rule = vercel.headers.find((h) => h.source === "/(.*)");
  const out = Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
  const csp = out["Content-Security-Policy"];
  if (csp) out["Content-Security-Policy"] = csp.replace(/connect-src ([^;]+)/, "connect-src $1 http://127.0.0.1:* ws://127.0.0.1:*");
  return out;
}

/**
 * Silniki ładowane na żądanie (OCR, Mermaid, PDF.js) leżą pod ścieżką z wersją w cache „immutable” — strona aplikacji
 * (fallback SPA zamiast brakującego pliku) nie może tam trafić. To samo dotyczy kawałków kodu z `/assets/`. Workbox wkleja treść funkcji do service workera.
 */
const notHtml = { cacheWillUpdate: async ({ response }: { response: Response }) => (response && !(response.headers.get("content-type") ?? "").includes("text/html") ? response : null) };

// https://vitejs.dev/config/
/** Paczki wczytane zawsze przy starcie (`index.html`), pomijane na listach wstępnego pobierania. */
const STARTUP_CHUNKS = /^assets\/(rolldown-runtime|vendor-(react|radix|yjs|dnd)|index)-[\w-]{8}\.js$/;

/**
 * Kilka plików `store.ts` albo `parse.ts` dawało paczki o tej samej nazwie i `public/sw-delta.js` nie wiedziałby, która jest która.
 * Taka paczka dostaje nazwę katalogu: `shifts-store-<skrót>.js`.
 */
const SAME_NAME = new Set(["esm", "model", "parse", "store", "summary", "web", "types", "utils", "dist", "src", "index"]);
function chunkName(chunk: { name: string; moduleIds: string[] }): string {
  if (!SAME_NAME.has(chunk.name)) return "assets/[name]-[hash].js";
  const parts = (chunk.moduleIds.at(-1) ?? "").split("?")[0].split(/[/\\]/).slice(0, -1).filter((d) => !["src", "dist", "lib", "esm"].includes(d));
  const dir = (parts.at(-1) ?? "").replace(/[^\w]/g, "");
  return dir ? `assets/${dir}-[name]-[hash].js` : "assets/[name]-[hash].js";
}

export default defineConfig(() => ({
  define: {
    __APP_BUILD__: JSON.stringify(buildId()),
    // Wersja do Google Play (`scripts/apk-local.ps1 -Store`): bez wydań z GitHuba i bez Health Connect.
    __STORE__: JSON.stringify(process.env.NOTKI_STORE === "1"),
  },
  preview: {
    headers: previewSecurityHeaders(),
  },
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    preloadTextFont(),
    VitePWA({
      // `"autoUpdate"` włącza `skipWaiting` mimo ustawienia niżej: nowa wersja przejmowała otwartą kartę i kasowała jej pliki.
      registerType: "prompt",
      injectRegister: null,
      filename: "sw.js",
      devOptions: { enabled: false },
      manifest: false,
      // Bez `includeAssets`: ikony i offline.html z `public/` łapie już `globPatterns` niżej — oba naraz
      // dublowały je w liście precache sw.js (6 plików, ok. 0,3 MB liczone podwójnie).
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
        // Manifest-only asset: fetched by the OS install UI, never by the app
        // itself — keep it out of the offline-critical precache.
        // Fonty: offline potrzebne są tylko podzbiory łacińskie (polski siedzi
        // w latin-ext); cyrylica/greka/wietnamski i tak ładują się tylko na żądanie.
        // Kroje stylów (Plan, Neon, Zorza, Miedź) i kroje tekstu do wyboru poza precache — pobiera je dopiero wybrany styl,
        // potem trzyma `skin-fonts` niżej. Tak samo Unbounded (nagłówki Neonu i Głębi) i JetBrains Mono (liczby; do pierwszego pobrania
        // zastępuje je systemowa czcionka o stałej szerokości) — 2026-12-30, odzyskane ok. 104 KiB precache.
        globIgnores: [
          "**/screenshot-wide.png",
          // Skrypty wczytywane przez sam worker (`importScripts`): przeglądarka trzyma je razem z nim.
          "**/sw-*.js",
          // Ikony 512 px (zwykła i maskowalna): tylko do instalacji i podglądu linku (og:image) — system pobiera je przy
          // instalacji, aplikacja offline ich nie używa (powiadomienia biorą `pwa-192.png`). 2026-11-25: budżet precache.
          "**/pwa-512*.png",
          // Ikona ekranu początkowego iPhone'a: system pobiera ją raz, przy instalacji (2026-12-30).
          "**/apple-touch-icon.png",
          "**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2",
          "**/{barlow-condensed,fraunces,bricolage-grotesque,inter,nunito,atkinson-hyperlegible-next,literata,manrope,lexend}-*.woff2",
          "**/{unbounded,jetbrains-mono}-*.woff2",
          // Zapasowy format czcionek: każda obsługiwana przeglądarka bierze woff2 z tej samej reguły (30 KB, 2026-12-29).
          "**/*.woff",
          // Eksport PDF (jsPDF + html2canvas + purify + index.es) i Statystyki: ~1,1 MB, rzadko używane.
          // Nie w precache — trafiają do cache `static-assets` przy pierwszym użyciu (offline wcześniej: błąd).
          "**/{exportPdf,index.es,html2canvas,purify.es,StatsDialog,jspdf.es.min,handoverPdf,reportPdf,pdfWriter}-*.js",
          // Wykresy (recharts, ~360 KB): Grafik „Rok” i Statystyki. Poza precache; `prefetchViewsWhenIdle` pobiera je w tle
          // przy pierwszej sesji online, potem leżą w `static-assets` (offline zostaje po pierwszym połączeniu).
          // Rolldown nazywa ten chunk od przypadkowego modułu w środku (dawniej „BarChart-*”, od 2026-12 „chart-style-*”);
          // `bundle.spec` sprawdza po zawartości, że wykresy nie wróciły do precache pod inną nazwą.
          // `YearPlots` to same wykresy roku: bez tamtej paczki i tak nie działają (2026-12-30).
          "**/{chart-style,YearPlots}-*.js",
          // Skan kodu QR do parowania (jsQR ~130 KB): parowanie i tak wymaga sieci, więc offline nic nie daje (2026-10-28, P3.2).
          "**/{jsQR,QrScanDialog}-*.js",
          // Synchronizacja WebRTC (y-webrtc ~110 KB): łączy urządzenia, więc i tak działa tylko z siecią;
          // po pierwszym połączeniu zostaje w `static-assets` (2026-11-02, H1.3 — budżet precache 4 MiB).
          "**/y-webrtc-*.js",
          "**/jobPdf-*.js",
          // Nauka (plan Pracy 2026-12-08, P1.2, decyzja właściciela): pobierana przy pierwszym wejściu do Nauki, potem w `static-assets`.
          "**/{QuizPanel,StudyBoard,StudyChecklist,StudyStats}-*.js",
          // Paczka dla księgowej (R3.5): ZIP z AES (@zip.js/zip.js, ~160 KB) raz w miesiącu i tak idzie przez sieć.
          "**/{zip.js,zip-reader,AccountantExportDialog}-*.js",
          // Edytor CodeMirror (~500 KB) za flagą `cmEditor`: tylko na żądanie, poza precache (plan rozbudowy, Faza 1a).
          "**/CmEditor-*.js",
          // Wzory (KaTeX: moduł, arkusz i kroje ~0,7 MB) tylko przy `$…$` w treści; potem w `static-assets` (plan Notatek 5.4).
          "**/{markdownMath,KaTeX_*}*",
          // Gramatyki kodu (kolorowanie bloków): pobierane przy pierwszym bloku w danym języku.
          "**/codelang-*.js",
          // Analizator planów (D2, 2026-11-01): widok poza precache, pobierany w tle przy pierwszej sesji online
          // (`prefetchViewsWhenIdle`) i trzymany w `static-assets`. `plansStore` zostaje — kopia danych go potrzebuje offline.
          "**/PlansView-*.js",
          // Silnik OCR (tesseract, ~9 MB w public/ocr/<wersja>/) i jego klient: tylko po „Pobierz silnik OCR”.
          "**/ocr/**",
          // Mermaid (diagramy w notatkach, plan Notatek 5.5): ~24 MB w public/mermaid/<wersja>/, ładowany przy pierwszym diagramie.
          "**/mermaid/**",
          // PDF.js (plany z PDF, plan końcowy P3): ~5,5 MB w public/pdf/<wersja>/ i klient `pdfClient` — dopiero przy pierwszym PDF.
          "**/pdf/**",
          "**/{pdfClient,pdfImport}-*.js",
          // DXF i narzędzia Planów (P4–P6 planu końcowego): parser w workerze, import, eksport, usterka z pinezki — części
          // leniwego widoku Planów, pobierane razem z nim (`static-assets`).
          "**/{dxf.worker,dxfClient,dxfImport,dxfHandlers,dxfDraw,planExport,pinJournal}-*.js",
          // Biblioteki OCR mają stałą nazwę z grupy `vendor-ocr` niżej. Wzorce „src-*” i „esm-*” (nazwy domyślne Rolldowna) łapały
          // też cudze paczki: kod QR parowania wypadł z precache i Ustawienia → Synchronizacja nie otwierały się offline.
          "**/{ocrClient,vendor-ocr}-*.js",
          // Lokalne AI (Faza 9): silnik ONNX w Workerze i widoki — bez pobranego modelu (~150 MB z sieci) i tak nic nie robią;
          // po pierwszym użyciu leżą w `static-assets`, więc z modelem działają offline. WASM silnika nie pasuje do `globPatterns`.
          "**/{embed.worker,meaningIndex,MeaningSettings,modelCache,SimilarNotes,TriageSuggest}-*.js",
          // Propozycje tras z obrazu (faza 5): klient i worker tylko po „Szukaj tras”.
          "**/{detectClient,planDetect,planDetect.worker}-*.js",
        ],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        importScripts: ["sw-delta.js", "sw-notifications.js", "sw-share.js", "sw-offline.js"],
        navigateFallback: "/index.html",
        runtimeCaching: [
          // Silnik OCR Analizatora planów: ścieżka z wersją, więc CacheFirst bez wygasania; po pierwszym pobraniu działa offline.
          // Przed regułami ogólnymi — wygrywa pierwsza pasująca.
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/ocr/"),
            handler: "CacheFirst",
            options: {
              cacheName: "ocr-engine",
              expiration: { maxEntries: 10 },
              cacheableResponse: { statuses: [200] },
              plugins: [notHtml],
            },
          },
          // Mermaid: ścieżka z wersją, więc CacheFirst; po pierwszym diagramie (z dowolnym typem) działa offline.
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/mermaid/"),
            handler: "CacheFirst",
            options: {
              cacheName: "mermaid-engine",
              expiration: { maxEntries: 260 },
              cacheableResponse: { statuses: [200] },
              plugins: [notHtml],
            },
          },
          // PDF.js: ścieżka z wersją, więc CacheFirst; po pierwszym PDF plany z PDF działają offline (CMapy i czcionki na żądanie).
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/pdf/"),
            handler: "CacheFirst",
            options: {
              cacheName: "pdf-engine",
              expiration: { maxEntries: 220 },
              cacheableResponse: { statuses: [200] },
              plugins: [notHtml],
            },
          },
          // Czcionki protokołu PDF (`public/fonts/protokol-*.ttf`): poza precache (budżet), ale po pierwszym użyciu działają offline.
          {
            urlPattern: ({ url }) => /\/fonts\/protokol-[^/]*\.ttf$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "pdf-fonts", expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: ({ url }) => /\/(barlow-condensed|fraunces|bricolage-grotesque|unbounded-latin|jetbrains-mono|inter|nunito|atkinson-hyperlegible-next|literata|manrope|lexend)-[^/]*\.woff2$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "skin-fonts", expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: {
              cacheName: "html-navigations",
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 7 },
              precacheFallback: { fallbackURL: "/offline.html" },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/assets\/.*\.(?:js|css|woff2?|png|svg|jpg|jpeg|webp)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "static-assets",
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 60 },
              // Własny plugin wyłącza domyślny warunek „tylko 200” — bez tej linii zapisałby się też błąd 404.
              cacheableResponse: { statuses: [200] },
              plugins: [notHtml],
            },
          },
          {
            urlPattern: ({ request, sameOrigin }) =>
              sameOrigin && (request.destination === "image" || request.destination === "font"),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "media-assets",
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),

  resolve: {
    alias: aliases,
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },

  build: {
    modulePreload: {
      // Każdy `import()` wymienia paczki do wstępnego pobrania, także te, które start i tak już wczytał. Te listy to
      // kilka KB w paczce wejściowej, a wskazówka dla wczytanej paczki nic nie daje. Gdyby któraś przestała być
      // w starcie, import dalej działa, tylko bez wskazówki.
      resolveDependencies: (_file, deps, { hostType }) => (hostType === "js" ? deps.filter((d) => !STARTUP_CHUNKS.test(d)) : deps),
    },
    rolldownOptions: {
      output: {
        chunkFileNames: chunkName,
        // Vite 8 (rolldown): `codeSplitting` zamiast `manualChunks`. Grupy dopasowane po ścieżce w node_modules.
        // React 19: renderer w `react-dom/client` (samo `react-dom` to cienka nakładka).
        // Bez „vendor-motion”: ręczna paczka wciągnęłaby całe framer-motion (z `domMax`) do startu; LazyMotion (App.tsx)
        // ładuje funkcje animacji osobno.
        // Deliberately no "vendor-pdf": jspdf is reachable only through the dynamic import() in exportPdf.ts. Forcing it
        // into a manual chunk made the shared __vitePreload helper land there too, so the main chunk got a *static*
        // import of vendor-pdf and the browser modulepreloaded all 391 KB of jsPDF on every page load.
        // minSize: rolldown dzieli startowy kod na wiele drobnych chunków (każdy z narzutem); scalamy je z sąsiadami.
        codeSplitting: {
          minSize: 20_000,
          groups: [
            { name: "vendor-react", test: /[/\\]node_modules[/\\](react|react-dom|scheduler|react-router|react-router-dom)[/\\]/ },
            // Gramatyki bloków kodu (plan Notatek 5.3): osobna grupa, żeby dało się ją wyłączyć z precache.
            { name: "codelang", test: /[/\\]node_modules[/\\](@codemirror[/\\]lang-(javascript|css|html|json|sql|python|yaml|xml)|@lezer[/\\](javascript|css|html|json|python|yaml|xml))[/\\]/ },
            // OCR Planów: stała nazwa do wyłączenia z precache (bez niej „src-*” i „esm-*”, jak wiele innych paczek).
            { name: "vendor-ocr", test: /[/\\]node_modules[/\\](tesseract\.js|wasm-feature-detect)[/\\]/, minSize: 0 },
            { name: "vendor-dnd", test: /[/\\]node_modules[/\\]@dnd-kit[/\\]/ },
            // Bez suwaka, przełącznika, zakładek i paska postępu: są tylko w Ustawieniach, Pracy i Statystykach,
            // więc nie muszą jechać w starcie (Plan-nowy 1.5). Wspólne części Radix zostają w grupie.
            { name: "vendor-radix", test: /[/\\]node_modules[/\\]@radix-ui[/\\](?!react-(slider|switch|tabs|progress)[/\\])/ },
            { name: "vendor-yjs", test: /[/\\]node_modules[/\\](yjs|lib0)[/\\]/ },
            // Reszta startu w jednym pliku zamiast ok. 90 małych (2026-12-28: pierwsze otwarcie 4,3 → 3,1 s na zwolnionym
            // telefonie). Biblioteki wyżej zostają osobno, bo rzadko się zmieniają i nie pobierają się przy każdej aktualizacji.
            { name: "start", tags: ["$initial"] },
            // Ikony spoza startu: ok. 40 plików po kilkaset bajtów w jednym.
            { name: "ikony", test: /[/\\]node_modules[/\\]lucide-react[/\\]/, minSize: 0 },
          ],
        },
      },
    },
  },
}));
