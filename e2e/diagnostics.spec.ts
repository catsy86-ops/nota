import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

test("raport diagnostyczny pobiera się bez treści notatek @smoke", async ({ page }) => {
  const secret = `sekret-${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(secret);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  // Nagłówek karty: pole tytułu kompozytora (textarea) też ma tę treść, póki zamyka się animacją.
  await expect(page.getByRole("heading", { name: secret, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  // Diagnostyka mieszka w „Kopia i dane” (przeniesiona z „Ogólne” w P2).
  await page.getByRole("tab", { name: "Kopia i dane" }).click();
  await page.getByRole("button", { name: /^Pokaż: kopia automatyczna/ }).click();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Pobierz", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^notatnik-diagnostyka-.*\.txt$/);

  const text = await readFile((await download.path())!, "utf8");
  expect(text).toContain("NOTKI — raport diagnostyczny");
  expect(text).toMatch(/notatki: [1-9]/);
  expect(text).not.toMatch(/build: dev/);
  expect(text).not.toContain(secret);
});
