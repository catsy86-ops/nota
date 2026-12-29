import { test, expect, type Page } from "@playwright/test";
import { seedNotes } from "./helpers";

// Faza 7 planu wyglądu (2026-12-13): szerokie ekrany. Notatki: kolumna siatki co najmniej 240 px, pole „Zapisz notatkę”
// na szerokość siatki; karta szeroka rozpina się tylko przy 2+ kolumnach. Dziś od 1280 px: dzień po lewej, Skrzynka,
// pole zapisu i notatki z dziś po prawej.

const T = Date.now() - 60_000;
const notes = [1, 2, 3, 4, 5].map((i) => ({
  id: `w${i}`, title: `Notatka ${i}`, content: `Treść ${i}`, color: "default", pinned: false, archived: false,
  labels: [], createdAt: T, updatedAt: T, wide: i === 1,
}));

async function open(page: Page, width: number, path: string) {
  await page.setViewportSize({ width, height: 900 });
  await seedNotes(page, notes);
  await page.goto(path);
  await expect(page.getByText("Notatka 5")).toBeVisible();
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test("Notatki 1440: kolumny co najmniej 240 px, pole zapisu na szerokość siatki, karta szeroka na dwie kolumny", async ({ page }) => {
  await open(page, 1440, "/");
  const grid = page.locator("[data-multi]").first();
  await expect(grid).toBeVisible();
  const g = (await grid.boundingBox())!;
  const plain = await box(page, '[data-note-id-wrap="w2"]');
  expect(plain.width).toBeGreaterThanOrEqual(240);
  const bar = await box(page, "[data-add-note-bar] > *");
  expect(Math.abs(bar.width - g.width)).toBeLessThanOrEqual(2);
  const wide = await box(page, '[data-note-id-wrap="w1"]');
  expect(wide.width).toBeGreaterThan(plain.width * 1.8);
});

test("Notatki w wąskiej treści (800 px): jedna kolumna, karta szeroka nie dokłada niejawnej drugiej", async ({ page }) => {
  await open(page, 800, "/");
  const wrap = page.locator('[data-note-id-wrap="w1"]');
  const grid = wrap.locator("xpath=..");
  await expect(grid).not.toHaveAttribute("data-multi");
  const g = (await grid.boundingBox())!;
  const w = (await wrap.boundingBox())!;
  expect(w.width).toBeLessThanOrEqual(g.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Dziś 1440: dwie kolumny — dzień po lewej, Skrzynka i pole zapisu po prawej", async ({ page }) => {
  await open(page, 1440, "/dzis");
  const split = page.locator("[data-today-split]");
  await expect(split).toHaveCSS("display", "grid");
  const side = await box(page, "[data-today-side]");
  const day = await box(page, ".today-stagger");
  expect(side.x).toBeGreaterThan(day.x + day.width);
  const inbox = await box(page, "[data-today-side] >> text=Skrzynka");
  expect(inbox.x).toBeGreaterThanOrEqual(side.x);
  const bar = await box(page, "[data-today-side] [data-add-note-bar]");
  expect(bar.y).toBeLessThan(day.y + day.height);
  // D6 planu rozwoju: notatki z dziś pod obiema kolumnami, na całą szerokość.
  const notes = await box(page, "main [data-note-id] >> nth=0");
  const splitBox = await box(page, "[data-today-split]");
  expect(notes.y).toBeGreaterThanOrEqual(splitBox.y + splitBox.height - 1);
  expect(notes.x).toBeLessThan(side.x);
});

test("Dziś 1024: jedna kolumna, pole zapisu pod kartami dnia", async ({ page }) => {
  await open(page, 1024, "/dzis");
  await expect(page.locator("[data-today-split]")).toHaveCSS("display", "contents");
  const day = await box(page, ".today-stagger");
  const bar = await box(page, "[data-add-note-bar]");
  expect(bar.y).toBeGreaterThan(day.y + day.height - 1);
});

const SUNDAY_EVENING = new Date(2026, 8, 27, 19, 0);

test("Dziś: „Przegląd tygodnia” od 1280 px w prawej kolumnie, węziej pod kartami dnia (U4.3)", async ({ page }) => {
  await page.clock.setFixedTime(SUNDAY_EVENING);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedNotes(page, [{ ...notes[1], id: "stara", title: "Stara notatka", updatedAt: SUNDAY_EVENING.getTime() - 50 * 86_400_000 }]);
  await page.goto("/dzis");
  await expect(page.locator("[data-today-side]").getByTestId("weekly-review")).toBeVisible();
  await expect(page.getByTestId("weekly-review")).toHaveCount(1);
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(page.locator(".today-stagger").getByTestId("weekly-review")).toBeVisible();
  await expect(page.getByTestId("weekly-review")).toHaveCount(1);
});

async function openSiteCard(page: Page, width: number, height = 800) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 3_600_000, kind: "ok", topic: null, text: "Podejścia", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();
  const card = page.getByTestId("site-card");
  await expect(card.getByTestId("site-stages")).toBeVisible();
  await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return card;
}

test("karta budowy 1280: stan i akcje obok zakładek, okno nie skacze przy zmianie zakładki", async ({ page }) => {
  const card = await openSiteCard(page, 1280);
  const side = (await card.getByTestId("site-card-side").boundingBox())!;
  const main = (await card.getByTestId("site-card-main").boundingBox())!;
  expect(main.x).toBeGreaterThanOrEqual(side.x + side.width - 1);
  expect(main.width).toBeGreaterThan(500);
  const before = (await card.boundingBox())!;
  for (const name of ["Materiał", "Punkty", "Pieniądze", "Papiery"]) {
    await card.getByRole("tab", { name }).click();
    expect(await card.boundingBox()).toEqual(before);
  }
  // Papiery są dłuższe niż okno: przewija się tylko prawa kolumna, akcje i pasek zakładek zostają na miejscu.
  await card.getByRole("button", { name: "Do archiwum" }).scrollIntoViewIfNeeded();
  await expect(card.getByRole("button", { name: "Do archiwum" })).toBeInViewport();
  await expect(card.getByRole("button", { name: "Wpis tutaj" })).toBeInViewport();
  await expect(card.getByRole("tab", { name: "Papiery" })).toBeInViewport();
  // Krzyżyk nie leży na ostatniej zakładce.
  const tabs = (await card.getByRole("tablist").boundingBox())!;
  const x = (await card.getByRole("button", { name: "Zamknij" }).boundingBox())!;
  expect(tabs.x + tabs.width).toBeLessThanOrEqual(x.x);
});

test("karta budowy 900: jedna kolumna jak dotąd", async ({ page }) => {
  const card = await openSiteCard(page, 900);
  const side = (await card.getByTestId("site-card-side").boundingBox())!;
  const main = (await card.getByTestId("site-card-main").boundingBox())!;
  expect(main.y).toBeGreaterThanOrEqual(side.y + side.height - 1);
  expect((await card.boundingBox())!.width).toBeLessThan(500);
});
