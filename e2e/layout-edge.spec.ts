import { test, expect, type Page } from "@playwright/test";
import { overflowing, seedNotes } from "./helpers";
import { SHIFT_TEST_PATTERNS, SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// Plan wyglądu i UX 2026-12-13, Faza 0.3: „nic poza krawędzią” przy 360 px. Żaden widoczny element nie wystaje
// za prawą krawędź okna. Pomijane są tylko elementy w kontenerze przewijanym w poziomie (`overflow-x: auto|scroll`)
// — do nich da się dojechać palcem. Przycięcie (`hidden`, `clip`) niczego nie usprawiedliwia: element ucięty
// przez `overflow-x: hidden` strony to właśnie ten błąd. Widoki jak w `visual.spec.ts`.

const T = new Date("2026-10-14T12:00:00").getTime();

const VIEWS = [
  "/", "/przypomnienia", "/kalendarz", "/grafik", "/praca",
  "/dzis", "/skrzynka", "/tydzien", "/archiwum", "/kosz", "/dlugi", "/cwiczenia", "/plany",
] as const;

test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

async function prepare(page: Page) {
  await page.clock.setFixedTime(T);
  await seedNotes(page, [
    { id: "e-1", title: "Zakupy", content: "Mleko, chleb, jajka", color: "default", pinned: true, archived: false, labels: ["dom"], createdAt: T, updatedAt: T },
    { id: "e-2", title: "Budowa", content: "Zamówić beton na poniedziałek", color: "sky", pinned: false, archived: false, labels: [], createdAt: T, updatedAt: T },
  ]);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.motion.v1", "reduced");
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
}

for (const path of VIEWS) {
  test(`nic poza krawędzią przy 360 px: ${path}`, async ({ page }) => {
    await prepare(page);
    await page.goto(path);
    await expect(page.locator("main").first()).toBeVisible();
    await expect(page.locator(".view-skeleton")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(await overflowing(page)).toEqual([]);
  });
}

test("nic poza krawędzią przy 360 px: /grafik ze zmianami", async ({ page }) => {
  await prepare(page);
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, patterns: SHIFT_TEST_PATTERNS }, "edge-shifts");
  await expect(page.getByRole("grid").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await overflowing(page)).toEqual([]);
});
