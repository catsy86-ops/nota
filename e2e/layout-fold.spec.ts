import { test, expect, type Page, type Locator } from "@playwright/test";
import { seedNotes } from "./helpers";
import { SHIFT_TEST_PATTERNS, SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// Plan wyglądu i UX 2026-12-13, Faza 0.2: „pierwszy ekran” przy 390 × 844. Dla każdego działu zapisuje, na jakiej
// wysokości zaczyna się główna treść, i ile wypełnionych (kolorowych) przycisków widać bez przewijania.
// Wynik idzie też do załącznika `fold.json` i adnotacji. Od Fazy 3 progi obowiązują (`ENFORCE`).

const ENFORCE = true;
const MAX_TOP = 420;
const MAX_FILLED = 1;
const T = new Date("2026-10-14T12:00:00").getTime();

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function prepare(page: Page) {
  await page.clock.setFixedTime(T);
  await seedNotes(page, [
    { id: "f-1", title: "Zakupy", content: "Mleko, chleb", color: "default", pinned: true, archived: false, labels: [], createdAt: T, updatedAt: T },
  ]);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.motion.v1", "reduced");
    if (sessionStorage.getItem("fold-seeded")) return;
    sessionStorage.setItem("fold-seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [{ id: "a", at: new Date("2026-10-13T09:00:00").getTime(), kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
}

/** Wypełniony przycisk = nasycone, kryjące tło (akcent, „+”, czerwony), w całości lub części w widocznym obszarze. */
function countFilled(page: Page): Promise<number> {
  return page.evaluate(() => {
    // Kolor przez płótno: style podają `oklch(…)`, a liczby z tego zapisu to nie RGB (kremowy kontur liczył się jako
    // „nasycony”). Płótno zwraca zwykłe RGBA każdego zapisu koloru.
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const parse = (c: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    let n = 0;
    for (const el of document.querySelectorAll<HTMLElement>("button, a, [role=button], [role=tab]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= innerHeight) continue;
      // Dolny pasek („+” i działy) jest wspólny dla całej aplikacji — liczymy przyciski samego ekranu.
      // Dymek (np. „Nowa odznaka” z „Zobacz”) znika sam i nie należy do ekranu.
      if (el.closest("nav, [data-sonner-toast]")) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || Number(cs.opacity) < 0.5) continue;
      const [rr, g, b, a = 1] = parse(cs.backgroundColor);
      if (a < 0.6 || rr === undefined) continue;
      const max = Math.max(rr, g, b) / 255, min = Math.min(rr, g, b) / 255;
      const l = (max + min) / 2;
      const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
      if (s > 0.35 && l > 0.15 && l < 0.85) n++;
    }
    return n;
  });
}

const VIEWS: { name: string; open: (page: Page) => Promise<void>; content: (page: Page) => Locator }[] = [
  {
    name: "grafik",
    open: (page) => withLegacyShifts(page, { types: SHIFT_TEST_TYPES, patterns: SHIFT_TEST_PATTERNS }, "fold-shifts"),
    content: (page) => page.getByRole("grid").first(),
  },
  { name: "kalendarz", open: async (page) => { await page.goto("/kalendarz"); }, content: (page) => page.getByRole("grid").first() },
  {
    name: "dziennik",
    open: async (page) => { await page.goto("/praca"); await page.getByRole("tab", { name: "Dziennik" }).click(); },
    // Początek listy (nagłówek tygodnia), nie pierwszy wiersz wpisu: plan mierzy, gdzie zaczyna się lista.
    content: (page) => page.getByTestId("journal-list"),
  },
  { name: "dzis", open: async (page) => { await page.goto("/dzis"); }, content: (page) => page.getByTestId("today-card") },
];

for (const view of VIEWS) {
  test(`pierwszy ekran: ${view.name}`, async ({ page }, info) => {
    await prepare(page);
    await view.open(page);
    const content = view.content(page);
    await expect(content).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = await content.boundingBox();
    const top = Math.round(box!.y);
    const filled = await countFilled(page);
    const result = { view: view.name, top, filled };
    info.annotations.push({ type: "fold", description: JSON.stringify(result) });
    await info.attach("fold.json", { body: JSON.stringify(result), contentType: "application/json" });
    if (ENFORCE) {
      expect(top, "początek treści").toBeLessThanOrEqual(MAX_TOP);
      expect(filled, "wypełnione przyciski").toBeLessThanOrEqual(MAX_FILLED);
    }
  });
}
