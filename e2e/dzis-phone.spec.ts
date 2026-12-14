import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("telefon: Dziś ma ciaśniejsze odstępy między kartami (16 px) @mobile", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes("iphone"), "tylko układ telefonu");
  await page.goto("/dzis");
  const main = page.locator("main").first();
  await expect(main).toBeVisible();
  // `gap-4` = 1rem: 16 px przy 100 %, a na dotyku domyślnie 112,5 % (DW-6) — liczymy od rozmiaru korzenia.
  const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await expect(main).toHaveCSS("row-gap", `${rem}px`);
});

test("komputer: Dziś zachowuje odstępy 40 px", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("iphone"), "układ komputera");
  await page.goto("/dzis");
  const main = page.locator("main").first();
  await expect(main).toBeVisible();
  await expect(main).toHaveCSS("row-gap", "40px");
});
