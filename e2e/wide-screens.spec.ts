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
