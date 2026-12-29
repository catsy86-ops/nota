import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(here, "..", "dist");
const assetsDir = path.join(distDir, "assets");

/**
 * Walks the *static* ES-module import graph of the built app, starting from the
 * entry <script type="module"> plus everything index.html asks the browser to
 * <link rel="modulepreload">. Dynamic `import("./x.js")` edges are deliberately
 * not followed — those are the lazy chunks, fetched only when a feature is used.
 */
function eagerChunks(): string[] {
  const html = readFileSync(path.join(distDir, "index.html"), "utf8");
  const roots = [...html.matchAll(/(?:src|href)="\/assets\/([A-Za-z0-9._-]+\.js)"/g)].map((m) => m[1]);
  expect(roots.length, "built index.html should reference at least the entry chunk").toBeGreaterThan(0);

  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(path.join(assetsDir, file), "utf8");
    // Static edges only: `from"./chunk.js"` / `import"./chunk.js"`.
    for (const m of code.matchAll(/(?:from|import)"\.\/([A-Za-z0-9._-]+\.js)"/g)) queue.push(m[1]);
  }
  return [...seen];
}

/** Names the chunks whose code matches `marker`, so a failure points at a file
 *  instead of dumping half a megabyte of minified bundle into the report. */
function chunksMatching(files: string[], marker: RegExp): string[] {
  return files.filter((f) => marker.test(readFileSync(path.join(assetsDir, f), "utf8")));
}

test("heavy optional libraries stay out of the eager page load @smoke", async () => {
  const eager = eagerChunks();
  const allChunks = readdirSync(assetsDir).filter((f) => f.endsWith(".js"));
  const lazy = allChunks.filter((f) => !eager.includes(f));

  // Regression guard: jsPDF (~390 KB) used to be dragged into the eager graph
  // by a manualChunks entry — the main chunk statically imported the jspdf
  // chunk just to reach the 1 KB __vitePreload helper that had been placed
  // there, so every visitor downloaded and executed all of jsPDF on load.
  expect(chunksMatching(eager, /jsPDF/), "jsPDF must only arrive through the dynamic import in exportPdf.ts").toEqual([]);
  // Same shape of bug for the other lazily-used heavyweights.
  expect(chunksMatching(eager, /html2canvas/), "html2canvas must stay lazy").toEqual([]);
  expect(chunksMatching(eager, /recharts/i), "recharts (StatsDialog) must stay lazy").toEqual([]);
  expect(chunksMatching(eager, /ZodError/), "zod (noteSchema) only loads for import/backup").toEqual([]);
  expect(chunksMatching(eager, /transferControlToOffscreen/), "canvas-confetti loads on the first effect").toEqual([]);
  expect(chunksMatching(eager, /rdp-months/), "react-day-picker loads with the date picker").toEqual([]);
  expect(chunksMatching(eager, /Levenshtein matrix/), "minisearch loads in idle time / on first search").toEqual([]);
  expect(chunksMatching(eager, /PERTAL²/), "study material (content.ts) loads with the Nauka view").toEqual([]);
  // L17 (przegląd 2026-10-20): nowe działy i ich ciężkie części muszą być leniwe.
  expect(chunksMatching(eager, /Pobrano obraz grafiku/), "obraz miesiąca (canvas/share) loads on click").toEqual([]);
  expect(chunksMatching(eager, /Premie w tym miesiącu/), "panel premii loads with the Grafik view").toEqual([]);
  expect(chunksMatching(eager, /Telefon hurtowni/), "pola karty budowy load with the Nauka view").toEqual([]);
  // M2.4: funkcje układu framer-motion (`domMax`, rzutowanie `layout`) tylko w leniwym `motionFeatures`.
  const motionLayout = /isProjectionDirty|resetSkewAndRotation|measuredBox/;
  expect(chunksMatching(eager, motionLayout), "domMax loads after start (LazyMotion, src/lib/motionFeatures.ts)").toEqual([]);
  expect(chunksMatching(lazy, motionLayout), "domMax should be present in a lazily loaded chunk").not.toEqual([]);

  // And jsPDF must actually still be *somewhere* — otherwise this test would
  // also pass if PDF export had silently been dropped from the build.
  expect(chunksMatching(lazy, /jsPDF/), "jsPDF should be present in a lazily loaded chunk").not.toEqual([]);
});

test("PDF export lazily fetches its chunk and produces a file", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");

  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(`PDF ${Date.now()}`);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();

  const jsRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/assets/") && r.url().endsWith(".js")) jsRequests.push(r.url());
  });

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Import / Eksport" }).click();
  await page.getByRole("menuitem", { name: "Eksportuj jako PDF" }).click();

  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  // The click — not the page load — is what pulled the PDF code down.
  expect(jsRequests.length, "clicking export should fetch at least one new chunk").toBeGreaterThan(0);
});

// 3.7 Budżety: progi zapadkowe na poziomie z 2026-10-11 (z małym zapasem) — rośnięcie paczki,
// precache albo DOM wychodzi w teście, a nie dopiero na telefonie. Cele z roadmapy (wejściowy JS
// ≤200 KB, precache ≤1,5 MB, DOM ≤3 000) nie są osiągnięte: precache 3,0 MB (decyzja 2026-10-17),
// DOM bez okienkowania (decyzja 2026-10-17); po każdym zejściu w dół obniż próg. Czasów (FAB, klawisz) tu nie ma — na współdzielonej maszynie CI skaczą.
const KB = 1024;
const BUDGET = {
  // 2026-10-15: 397 KB po React 19 (react-dom/client ~74 z routerem, index 218). Do odzyskania: LazyMotion (plan UI 3.4).
  // 2026-10-15: 372,4 KB po LazyMotion (funkcje framer-motion ~18 KB w osobnej paczce) i deduplikacji Radix.
  // 2026-10-16: 380 KB po właściwościach notatek (`lib/noteProps.ts`, kolumny w tabeli, mapa w Yjs) — próg 384 KB; do odzyskania przy LazyMotion/Radix.
  // 2026-10-16: 390 KB po funkcjach Notatek i Pracy → 383 KB: płótno, „Znajdź i zamień”, okno szablonu leniwie,
  // `journalRefsIn` w osobnym module, dane Pracy w kopii zapasowej importowane dynamicznie.
  // 2026-10-18: 393 402 B po synchronizacji (krótkie kody, diagnostyka, ponowne łączenie) — próg podniesiony do 385 KB
  // (decyzja użytkownika). Przy każdym zejściu w dół obniż próg.
  // 2026-10-19: 385,4 KB po Długach, pasku „+” i poprawkach pustych stanów — próg 386 KB (decyzja użytkownika).
  // 2026-10-19: 395 319 B (386,0 KB) po terminach z Praca na Dziś i w Terminach — próg 387 KB (decyzja użytkownika).
  // 2026-10-19: 396 282 B (387,0 KB) po oknie przywracania z raportem pominiętych załączników — próg 388 KB (decyzja użytkownika).
  // 2026-10-20: 389 KB po fazach Ustawień 3, Synchronizacji 4 (lista urządzeń), Kalendarza 1–2, Przypomnień 1 — próg 390 KB (decyzja użytkownika).
  // 2026-10-20: 390,1 KB po dziale Ćwiczenia (ikony w menu i palecie, odżywki w kopii) — próg 392 KB; widok leniwie, do odzyskania przy LazyMotion/Radix.
  // 2026-10-20: 392,1 KB po poprawkach przeglądu kodu (przywracanie grafików, przypomnienie treningu, stawka dodatku) — próg 393 KB.
  // 2026-10-21: 402 581 B po PWA (odświeżanie aktualizacji przy schowaniu karty, otwieranie plików z systemu) — próg 394 KB (decyzja do potwierdzenia).
  // 2026-10-21: 393,1 KB (402 565 B) — próg podniesiony do 396 KB (decyzja użytkownika).
  // 2026-10-21: 400,33 KB po Cofnij w Grafiku (UndoManager w Yjs) — próg 401 KB (decyzja użytkownika).
  // 2026-10-22: 411 708 B (402,06 KB) po Fali 3 (quiz, czytnik niemodalny, pigułka zapisu) — próg 403 KB (decyzja użytkownika).
  // 2026-10-22: 411 136 B (401,50 KB) po leniwych oknach „Udostępnij” i „Historia wersji” — próg 402 KB.
  // 2026-10-23: 412 179 B (402,5 KB) przed Fazą 0 planu rozbudowy — próg podniesiony do 500 KB (decyzja właściciela).
  // 2026-12-03: 512 156 B po planie Budowa i Dziennik (przekroczone o ~130 B już na 789345dc) — próg 520 KB (decyzja właściciela C6).
  // 2026-12-19: 534 621 B (522,1 KB) po B2.2 (obraz w miejscu kursora); już przed nim 532 740 B po Fali 0 planu
  // dopracowania — próg 525 KB (decyzja właściciela).
  // 2026-12-28: 524,9 → ok. 496 KB po połączeniu startu w jeden plik (grupa `start` w `vite.config.ts`) — próg 505 KB.
  eagerJsGzip: 505 * KB,
  // 2026-12-28: 99 → 6 plików. Więcej znaczy, że grupa `start` przestała łapać kod startowy.
  eagerFiles: 10,
  // 2026-10-11: 357 KB (index 214 + react/motion/radix/dnd)
  // 2026-10-16: 4,37 → 4,03 MB — `includeAssets` dublował 6 plików z `public/` (łapie je `globPatterns`).
  // 2026-10-17: 4,09 → 3,00 MB — PDF (jsPDF/html2canvas/purify), Statystyki poza precache (cache `static-assets` po pierwszym użyciu).
  // Cel 1,5 MB wymagałby też Nauki, Grafiku i Markdownu poza precache — nie zrobione, bo łamie offline-first tych działów.
  // 2026-10-21: 3 276 392 B (3,12 MB, 106 plików) po stylach Matryca i Hydraulika (MatrixRain, skins.css) — próg 3,2 MB (decyzja użytkownika).
  precacheBytes: 5.05 * KB * KB, // 2026-12-28: 5,15 → 5,05 MiB po połączeniu małych plików (zmierzone ok. 5061 KiB, 354 pliki zamiast 488). 2026-12-23: 5,05 → 5,15 MiB (decyzja właściciela; zmierzone 5193,5 KiB, 377 plików po Fali 3: Notatki, Dziś, Skrzynka, T1 część i T5 — Fala 3 dołożyła ok. 46 KiB). 2026-12-19: 5,0 → 5,05 MiB (decyzja właściciela; zmierzone 5 259 755 B, 377 plików po B2.2 — już przed nim 5 254 516 B po Fali 0 planu dopracowania). 2026-12-15: 4,95 → 5,0 MiB (zgoda właściciela w planie rozwoju i QoL, F1; zmierzone 5 190 568 B, 365 plików — o ~0,1 KiB ponad próg po Etapie 2 i K1 kanwy; zapas ~51 KiB na K2/K3/A-1). 2026-12-07: 4,85 → 4,95 MiB (decyzja właściciela; zmierzone 5 085 336 B po planie „Praca w pracy” i scaleniu startu — zapas był ~250 B). 2026-12-03: 4,75 → 4,85 MiB (decyzja właściciela C6; zmierzone 4 994 686 B, 331 plików po P2.3–P4.3). 2026-12-01: 4,65 → 4,75 MiB (decyzja właściciela M-1 planu 15 stylów: próg w górę zamiast leniwego CSS stylów; pięć nowych stylów z wzorami SVG to ok. 73 KB CSS, zmierzone 4 801 KiB po nich). 2026-11-25: 4,62 → 4,65 MiB (decyzja właściciela; zmierzone 4 845 529 B, 307 plików: Trusted Types S1.1, znacznik „serwer lokalny” S1.2). 2026-11-23 (później): 4,6 → 4,62 MiB (decyzja właściciela, wariant A; zmierzone 4 823 575 B, 305 plików: Mermaid jako obraz blob: S1.6, podział Index A2.3–A2.4, licznik renderów A2.5 — zapas ~20 KiB). 2026-11-23: 4,4 → 4,6 MiB (decyzja właściciela; zmierzone 4,57 MiB, 301 plików — przekroczone już na 7ef014c0 po planie warstwy wizualnej i ruchu). 2026-11-13: 4,3 → 4,4 MiB (zmierzone 4 529 642 B, 267 plików: kartoteka klientów — leniwy chunk ClientsView 12,9 KB i przetasowanie wspólnych chunków; decyzja właściciela, wariant 1). Wcześniej: 2026-11-12: 4,25 → 4,3 MiB (zmierzone 4 462 812 B, 256 plików: korekty i szyfrowany eksport faktur KSeF, Ćwiczenia 2.x/3.4/4.x, silnik wyszukiwania notatek w Workerze — jeden wspólny Worker z Pracą, bez drugiej kopii MiniSearch; zatwierdzone przez właściciela 2026-11-12). 2026-11-11: 4,2 → 4,25 MiB (B5.6: Worker wyszukiwania dubluje MiniSearch, +19 KB; zmierzone 4 405 350 B, 246 plików; do potwierdzenia przez właściciela). 2026-11-05: 4,0 → 4,2 MiB (decyzja właściciela przed Etapem 2 nowego planu; zmierzone 4 182 396 B = 3,989 MiB, 233 pliki, zapas był 11,6 KiB). 2026-10-30: 3,9 → 4,0 MiB (decyzja właściciela, T-10 planu motywów; zmierzone 4 087 501 B = 3,898 MiB, 219 plików, po Fali 0 i przed Falą 1). 2026-10-27 (później): 3,8 → 3,9 MiB (decyzja właściciela; zmierzone 4 022 837 B = 3,836 MiB, 204 pliki, po planie motywów: akcenty, drugie schematy, Odblask, Kafle, Tablica). 2026-10-27: 3,4 → 3,8 MiB (decyzja właściciela, 2026-10-27; zmierzone 3 949 725 B = 3,767 MiB po Nowym terminie, Widoku z punktami 3.10, preferencjach 3.12, Fazie 5 i wczesnym ładowaniu 4.1 — 197 plików). 2026-10-26: 3,2 → 3,4 MiB (Terminy 1.1–1.6, T-4, 1.2, parser dat, Skrzynka S-1, Powłoka). 2026-10-11: 3,85 MB, 72 plików
  // 2026-12-24: 78 004 B (76,2 KB) — arkusz aplikacji z 15 stylami 70 021 B i KaTeX 7 983 B. Style zostają w jednym arkuszu (decyzja M-1).
  cssGzip: 78 * KB,
  domPhone: 10_500, // 2026-10-11: 9 763 przy 300 notatkach (mozaika)
  domDesktop: 20_500, // 2026-10-11: 19 220 — akcje kafla w DOM dla najechania
};

test("budżet: wejściowy JS (gzip) @smoke", () => {
  const sizes = eagerChunks().map((f) => [f, gzipSync(readFileSync(path.join(assetsDir, f))).length] as const);
  const total = sizes.reduce((a, [, n]) => a + n, 0);
  expect(total, `wejściowy JS ${Math.round(total / KB)} KB gzip: ${sizes.map(([f, n]) => `${f} ${Math.round(n / KB)}`).join(", ")}`).toBeLessThanOrEqual(BUDGET.eagerJsGzip);
  expect(sizes.length, "liczba plików startowych").toBeLessThanOrEqual(BUDGET.eagerFiles);
});

test("budżet: CSS całej aplikacji @smoke", () => {
  const sizes = readdirSync(assetsDir).filter((f) => f.endsWith(".css")).map((f) => [f, gzipSync(readFileSync(path.join(assetsDir, f))).length] as const);
  const total = sizes.reduce((a, [, n]) => a + n, 0);
  expect(total, `CSS ${(total / KB).toFixed(1)} KB gzip: ${sizes.map(([f, n]) => `${f} ${Math.round(n / KB)}`).join(", ")}`).toBeLessThanOrEqual(BUDGET.cssGzip);
});

test("wykresy (recharts) poza precache i paczką startową @smoke", () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  const precachedJs = [...sw.matchAll(/url:"assets\/([^"]+\.js)"/g)].map((m) => m[1]);
  // Po zawartości, nie po nazwie: chunk zmienił nazwę i niepostrzeżenie dołożył ok. 360 KB do plików offline.
  const marker = /recharts-responsive-container/;
  const all = chunksMatching(readdirSync(assetsDir).filter((f) => f.endsWith(".js")), marker);
  expect(all, "znacznik recharts musi gdzieś być, inaczej test nic nie sprawdza").not.toEqual([]);
  expect(all.filter((f) => precachedJs.includes(f)), "recharts w precache").toEqual([]);
  expect(all.filter((f) => eagerChunks().includes(f)), "recharts w paczce startowej").toEqual([]);
});

test("budżet: precache service workera @smoke", () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  const urls = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  expect(urls.length, "sw.js powinien mieć listę precache").toBeGreaterThan(10);
  const total = urls.reduce((a, u) => a + statSync(path.join(distDir, u)).size, 0);
  expect(total, `precache ${(total / KB / KB).toFixed(2)} MB (${urls.length} plików)`).toBeLessThanOrEqual(BUDGET.precacheBytes);
});

/** Wzorce `globIgnores` z vite.config.ts; `{a,b}` rozwinięte na osobne wzorce (najwyżej jeden nawias we wzorcu). */
function precacheIgnores(): string[] {
  const src = readFileSync(path.resolve(here, "..", "vite.config.ts"), "utf8");
  const block = src.slice(src.indexOf("globIgnores: ["), src.indexOf("maximumFileSizeToCacheInBytes"));
  return [...block.matchAll(/^\s*"([^"]+)",/gm)].flatMap(([, p]) => {
    const [, before, options, after] = /^([^{]*)\{([^}]*)\}(.*)$/.exec(p) ?? [];
    return options === undefined ? [p] : options.split(",").map((o) => before + o + after);
  });
}

/** Dopasowanie wzorca: tylko `**` i `*`, bo innych znaków te wzorce nie używają. */
function globMatches(file: string, glob: string): boolean {
  const source = glob.split(/(\*\*\/|\*\*|\*)/).map((part) =>
    part === "**/" ? "(?:.*/)?" : part === "**" ? ".*" : part === "*" ? "[^/]*" : part.replace(/[.+?^$()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${source.join("")}$`).test(file);
}

/** Zabezpieczenia, które dziś nie muszą w nic trafiać: zestawy znaków spoza `fonts-latin` i katalogi silników bez plików z `globPatterns`. */
const GUARD_ONLY = /cyrillic|greek|vietnamese|^\*\*\/(ocr|mermaid|pdf)\/\*\*$/;

test("koszyki precache: każdy wzorzec trafia w plik, każdy plik ma koszyk @smoke", () => {
  const files = readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(distDir, path.join(d.parentPath, d.name)).replaceAll("\\", "/"))
    .filter((f) => /\.(js|css|html|ico|png|svg|woff2?)$/.test(f));
  const ignores = precacheIgnores();
  expect(ignores.length, "wzorce globIgnores odczytane z vite.config.ts").toBeGreaterThan(20);

  // Martwy wzorzec = chunk zmienił nazwę i mógł po cichu wrócić do plików offline (tak było z wykresami).
  const dead = ignores.filter((p) => !GUARD_ONLY.test(p) && !files.some((f) => globMatches(f, p)));
  expect(dead, "wzorce globIgnores bez żadnego pliku").toEqual([]);

  const precached = new Set([...readFileSync(path.join(distDir, "sw.js"), "utf8").matchAll(/url:"([^"]+)"/g)].map((m) => m[1]));
  const lost = files.filter((f) => !precached.has(f) && !/^(sw|workbox-[\w-]+)\.js$/.test(f) && !ignores.some((p) => globMatches(f, p)));
  expect(lost, "pliki poza precache i bez wzorca (np. większe niż maximumFileSizeToCacheInBytes)").toEqual([]);
});

/** Paczki świadomie poza precache → kto z precache może ich statycznie potrzebować (offline działa dopiero po pierwszym użyciu online). */
const ONLINE_FIRST: Record<string, RegExp> = {
  pdfWriter: /Pdf$/, // eksporty PDF
  codelang: /^code(Highlight|Languages)$/, // bez nich blok kodu jest zwykłym tekstem
  meaningIndex: /^(suggestions|InboxDuplicates)$/, // dodatki przez `lazyOptional`
  PlansView: /^(dxf-parse|summary)$/, // części widoku Planów
  "chart-style": /^YearCharts$/, // wykresy roku w Grafiku
};

test("offline: paczka z precache ma w precache także swoje statyczne importy @smoke", () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  const precached = new Set([...sw.matchAll(/url:"assets\/([^"]+\.js)"/g)].map((m) => m[1]));
  // Skrót w nazwie ma 8 znaków i sam może zawierać „-”.
  const base = (f: string) => f.replace(/-[\w-]{8}\.js$/, "");
  const broken: string[] = [];
  for (const file of precached) {
    const code = readFileSync(path.join(assetsDir, file), "utf8");
    for (const [, dep] of code.matchAll(/(?:from|import)"\.\/([A-Za-z0-9._-]+\.js)"/g)) {
      if (!precached.has(dep) && !ONLINE_FIRST[base(dep)]?.test(base(file))) broken.push(`${file} → ${dep}`);
    }
  }
  expect(broken, "te paczki nie wczytają się offline").toEqual([]);
});

const NOW = Date.now();
const NOTES_300 = Array.from({ length: 300 }, (_, i) => ({
  id: `b${i}`, title: `Notatka ${i}`, content: Array.from({ length: 1 + (i % 4) }, (_, k) => `Linia ${k} notatki ${i}`).join("\n\n"),
  color: "default", pinned: i < 3, archived: false, trashed: false, trashedAt: null, labels: i % 3 ? ["praca"] : [], reminder: null,
  priority: "none", images: [], checklist: [], folderId: null, order: i, createdAt: NOW - i * 1000, updatedAt: NOW - i * 1000,
}));

for (const [name, opts, limit] of [
  ["telefon", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, BUDGET.domPhone],
  ["komputer", { viewport: { width: 1440, height: 900 } }, BUDGET.domDesktop],
] as const) {
  test(`budżet: DOM przy 300 notatkach — ${name}`, async ({ browser }) => {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    await page.addInitScript((notes) => {
      localStorage.setItem("kaczy.tour.seen.v1", "1");
      localStorage.setItem("kaczy-notes-data", JSON.stringify(notes));
    }, NOTES_300);
    await page.goto("/");
    // Siatka montuje karty przy przewijaniu (Cykl 3): na starcie tylko pierwsze paczki, nie wszystkie 300.
    await expect(page.locator("[data-note-id-wrap]").first()).toBeVisible();
    expect(await page.locator("[data-note-id-wrap]").count()).toBeLessThan(300);
    // Najgorszy przypadek budżetu: przewinięcie do końca, aż w DOM są wszystkie kafle.
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      expect(await page.locator("[data-note-id-wrap]").count()).toBe(300);
    }).toPass({ timeout: 60_000 });
    const nodes = await page.evaluate(() => document.getElementsByTagName("*").length);
    expect(nodes, `${nodes} węzłów DOM`).toBeLessThanOrEqual(limit);
    await context.close();
  });
}

test("Analizator planów: OCR i widok Planów poza precache, silnik z własnego adresu @smoke", async () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  const precached = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  expect(precached.filter((u) => /(^|\/)ocr\/|PlansView-|ocrClient-|detectClient-|planDetect/.test(u)), "D2: Plany, OCR i propozycje tras pobierane na żądanie").toEqual([]);
  // Po zawartości, nie po nazwie: biblioteka tesseract.js (chunk „src-*”) i wykrywanie SIMD nie mogą wejść do precache.
  const precachedJs = precached.filter((u) => u.startsWith("assets/") && u.endsWith(".js")).map((u) => u.slice("assets/".length));
  expect(chunksMatching(precachedJs, /workerBlobURL|tesseract-core|WebAssembly\.validate\(new Uint8Array\(\[0,97,115,109,1,0,0,0,1,5,1,96,0,1,123/), "tesseract.js poza precache").toEqual([]);
  expect(sw, "reguła CacheFirst dla silnika OCR").toContain("ocr-engine");
  for (const f of ["worker.min.js", "tesseract-core-simd-lstm.wasm", "tesseract-core-lstm.wasm", "pol.traineddata.gz", "eng.traineddata.gz"]) {
    expect(statSync(path.join(distDir, "ocr", "7.0.0", f)).size, `dist/ocr/7.0.0/${f} (scripts/copy-ocr.mjs)`).toBeGreaterThan(0);
  }
  // Żadnego CDN: domyślny adres tesseracta (jsDelivr) nie może być jedynym źródłem — klient ustawia ścieżki lokalne.
  const client = readdirSync(assetsDir).filter((f) => /^ocrClient-.*\.js$/.test(f));
  expect(chunksMatching(client, /\/ocr\//), "ocrClient wskazuje /ocr/<wersja>").toEqual(client);
  expect(chunksMatching(eagerChunks(), /workerBlobURL|tesseract/), "OCR poza paczką startową").toEqual([]);
});

test("nowa wersja czeka: service worker przejmuje kartę dopiero na prośbę aplikacji @smoke", () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  expect(sw, "aplikacja podmienia wersję wiadomością SKIP_WAITING").toContain("SKIP_WAITING");
  // Jedyne wywołanie stoi w obsłudze tej wiadomości; wywołane od razu kasuje pliki otwartej karty.
  expect(sw.match(/skipWaiting\(\)/g)).toHaveLength(1);
  expect(sw).toMatch(/SKIP_WAITING["'][^;]{0,20}self\.skipWaiting\(\)/);
});

test("Mermaid (diagramy w notatkach): poza precache, z własnego adresu, z regułą CacheFirst @smoke", () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  const precached = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  expect(precached.filter((u) => u.startsWith("mermaid/")), "plan Notatek 5.5: biblioteka Mermaid pobierana na żądanie").toEqual([]);
  expect(sw, "reguła CacheFirst dla Mermaida").toContain("mermaid-engine");
  const version = JSON.parse(readFileSync(path.join(distDir, "..", "package.json"), "utf8")).dependencies.mermaid as string;
  expect(statSync(path.join(distDir, "mermaid", version, "mermaid.esm.min.mjs")).size, "dist/mermaid (scripts/copy-mermaid.mjs)").toBeGreaterThan(0);
  expect(chunksMatching(eagerChunks(), /mermaid\.esm\.min|\/mermaid\//), "Mermaid poza paczką startową").toEqual([]);
});

test("PDF.js (plany z PDF, plan końcowy P3): poza precache i paczką startową, z własnego adresu, z regułą CacheFirst @smoke", () => {
  const sw = readFileSync(path.join(distDir, "sw.js"), "utf8");
  const precached = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  expect(precached.filter((u) => /(^|\/)pdf\/|pdfClient-|pdfImport-/.test(u)), "PDF.js i klient PDF pobierane przy pierwszym PDF").toEqual([]);
  expect(sw, "reguła CacheFirst dla PDF.js").toContain("pdf-engine");
  const version = JSON.parse(readFileSync(path.join(distDir, "..", "package.json"), "utf8")).dependencies["pdfjs-dist"] as string;
  for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs", "wasm/openjpeg.wasm"]) {
    expect(statSync(path.join(distDir, "pdf", version, f)).size, `dist/pdf/${f} (scripts/copy-pdf.mjs)`).toBeGreaterThan(0);
  }
  expect(chunksMatching(eagerChunks(), /pdf\.min\.mjs|\/pdf\/\d/), "PDF.js poza paczką startową").toEqual([]);
  const client = readdirSync(assetsDir).filter((f) => /^pdfClient-.*\.js$/.test(f));
  expect(client.length, "osobny chunk pdfClient").toBeGreaterThan(0);
  expect(chunksMatching(client, /\/pdf\//), "pdfClient wskazuje /pdf/<wersja>").toEqual(client);
});
