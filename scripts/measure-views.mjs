// Pomiar działów trzymanych w `<Activity>` (Plan-nowy 3.5). Pixel 7 + dławienie CPU, bez prawdziwego telefonu.
// Dla każdego działu: pierwsze wejście, powrót po wizycie w Notatkach, pamięć przy otwartym dziale i po wyjściu z niego.
// Działy trzymane po wyjściu (dziś Praca i Grafik, `useViewShell.ts`) mają tani powrót i koszt pamięci po wyjściu;
// pozostałe pokazują, ile kosztowałoby ich trzymanie (pamięć przy otwartym dziale) i ile kosztuje powrót bez tego.
// Użycie: node scripts/measure-views.mjs <seed.json> [adres=http://127.0.0.1:4174] [powtórzenia=5] [dławienie=4]
// `seed.json` z `node scripts/seed-praca.mjs seed.json 3000 40`; aplikacja zbudowana (`npm run build && npx vite preview --port 4174`).
import { readFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

const [seedFile, base = "http://127.0.0.1:4174", runsArg = "5", throttleArg = "4"] = process.argv.slice(2);
if (!seedFile) { console.error("Podaj plik seed (node scripts/seed-praca.mjs)."); process.exit(1); }
const RUNS = Number(runsArg);
const THROTTLE = Number(throttleArg);

const dump = JSON.parse(JSON.parse(readFileSync(seedFile, "utf8")).study);
const legacy = JSON.stringify({ site: dump.journal.at(-1)?.site ?? "", journal: dump.journal });
const NOW = Date.now();
const notes = Array.from({ length: 300 }, (_, i) => ({
  id: `n${i}`, title: `Notatka ${i}`, content: `Treść notatki ${i}. ${"Kilka słów na dwie linijki. ".repeat(1 + (i % 3))}`,
  color: "default", pinned: false, archived: false, labels: i % 4 ? [] : ["dom"], order: i,
  createdAt: NOW - i * 3_600_000, updatedAt: NOW - i * 3_600_000,
}));

const VIEWS = [["dzis", "/dzis"], ["kalendarz", "/kalendarz"], ["przypomnienia", "/przypomnienia"], ["grafik", "/grafik"], ["praca", "/praca"]];

const log = (m) => process.stderr.write(`[pomiar] ${m}\n`);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const round = (n) => Math.round(n);

const browser = await chromium.launch();

async function freshPage() {
  const context = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await context.newPage();
  await page.addInitScript(([blob, n]) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("kaczy.study.v1", blob);
      localStorage.setItem("kaczy-notes-data", JSON.stringify(n));
    }
  }, [legacy, notes]);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  return { context, page, cdp };
}

/** Pamięć po odśmieceniu — bez tego różnice kilku MB giną w szumie. */
async function heapMB(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  return metrics.find((m) => m.name === "JSHeapUsedSize").value / 1_048_576;
}

/** Przejście jak w aplikacji (historia + popstate, bez przeładowania); czas do dwóch klatek po zniknięciu szkieletu. */
function go(page, path) {
  return page.evaluate(async (p) => {
    const t0 = performance.now();
    history.pushState({}, "", p);
    dispatchEvent(new PopStateEvent("popstate"));
    const deadline = t0 + 30_000;
    await new Promise((resolve, reject) => {
      const check = () => {
        const main = document.querySelector("main");
        const ready = main && main.childElementCount > 0 && !document.querySelector("[data-testid=view-skeleton]");
        if (ready) resolve(); else if (performance.now() > deadline) reject(new Error(`timeout: ${p}`)); else requestAnimationFrame(check);
      };
      check();
    });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t0;
  }, path);
}

const samples = Object.fromEntries(VIEWS.map(([k]) => [k, { pierwszeMs: [], powrotMs: [], pamiecOtwartyMB: [], pamiecPoWyjsciuMB: [] }]));
const baseHeap = [];
const endHeap = [];

for (let run = 0; run < RUNS; run++) {
  log(`sesja ${run + 1}/${RUNS}`);
  const { context, page, cdp } = await freshPage();
  await page.goto(`${base}/`);
  await page.locator("main h3, main [role=heading]").first().waitFor({ timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  let before = await heapMB(cdp);
  baseHeap.push(before);
  for (const [key, path] of VIEWS) {
    const s = samples[key];
    s.pierwszeMs.push(await go(page, path));
    await page.waitForTimeout(800);
    s.pamiecOtwartyMB.push((await heapMB(cdp)) - before);
    await go(page, "/");
    await page.waitForTimeout(800);
    const after = await heapMB(cdp);
    s.pamiecPoWyjsciuMB.push(after - before);
    s.powrotMs.push(await go(page, path));
    await page.waitForTimeout(500);
    await go(page, "/");
    await page.waitForTimeout(500);
    before = await heapMB(cdp);
  }
  endHeap.push(before);
  await context.close();
}

await browser.close();
const stat = (a, digits = 0) => { const m = median(a); return digits ? Math.round(m * 10 ** digits) / 10 ** digits : round(m); };
const result = {
  base, throttle: THROTTLE, runs: RUNS, wpisyPracy: dump.journal.length, notatki: notes.length,
  pamiecNotatkiMB: stat(baseHeap, 1), pamiecNaKoniecMB: stat(endHeap, 1),
  dzialy: Object.fromEntries(Object.entries(samples).map(([k, s]) => [k, {
    pierwszeMs: stat(s.pierwszeMs), powrotMs: stat(s.powrotMs),
    pamiecOtwartyMB: stat(s.pamiecOtwartyMB, 1), pamiecPoWyjsciuMB: stat(s.pamiecPoWyjsciuMB, 1),
  }])),
};
console.log(JSON.stringify(result, null, 2));
