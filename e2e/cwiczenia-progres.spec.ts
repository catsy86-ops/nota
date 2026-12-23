import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// Plan dopracowania, Ćwiczenia: CW1 (wykres z osią dat), CW2 (rekordy), CW3 („Użyj ostatnich” z zapasem), CW5 (dieta, CSV odżywek).

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("iphone"), "układ komputera — wszystkie sekcje naraz");
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/cwiczenia");
});

async function logSet(page: Page, reps: string, kg: string, yesterday = false) {
  await page.getByLabel("Powtórki, seria 1").fill(reps);
  await page.getByLabel("Ciężar kg, seria 1").fill(kg);
  if (yesterday) await page.getByRole("group", { name: "Dzień treningu" }).getByRole("button", { name: "Wczoraj" }).click();
  await page.getByRole("button", { name: "Zapisz serie" }).click();
}

test("CW1–CW3: rekord z opisem, „Użyj ostatnich” z zapasem, wykres i rekordy w historii", async ({ page }) => {
  await logSet(page, "8", "20", true);
  await expect(page.getByText(/Ostatnio .*8×20 kg/)).toBeVisible();
  await page.getByRole("button", { name: "Zapas 2 powtórzeń" }).click();
  await logSet(page, "10", "22,5");
  await expect(page.getByText(/Nowy rekord: .* — 22,5 kg/)).toBeVisible();
  await expect(page.getByText(/Także: szacowane maksimum 30 kg/)).toBeVisible();

  await page.getByRole("button", { name: "Użyj ostatnich" }).click();
  await expect(page.getByLabel("Ciężar kg, seria 1")).toHaveValue("22,5");
  await expect(page.getByRole("button", { name: "Zapas 2 powtórzeń" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: /^Historia:/ }).click();
  await expect(page.getByTestId("exercise-records")).toContainText("10 × 22,5 kg");
  const chart = page.getByTestId("exercise-chart");
  await expect(chart.getByRole("img", { name: /Najcięższa seria, ostatnie 90 dni: 2 treningi/ })).toBeVisible();
  await chart.getByRole("button", { name: "Szacowane maksimum" }).click();
  await expect(chart.getByRole("img", { name: /Szacowane maksimum na 1 powtórzenie/ })).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('[data-testid="exercise-history"]').analyze();
  expect(axe.violations).toEqual([]);
});

test("CW5: „Powtórz wczoraj” bez dublowania i poprawka ulubionego", async ({ page }) => {
  const add = async (name: string, yesterday: boolean) => {
    await page.getByLabel("Co zjedzono").fill(name);
    if (yesterday) await page.getByRole("group", { name: "Dzień posiłku" }).getByRole("button", { name: "Wczoraj" }).click();
    await page.getByRole("button", { name: "Dodaj posiłek", exact: true }).click();
  };
  await add("Owsianka", true);
  await add("Zupa", true);
  await add("Owsianka", false);
  await page.getByRole("button", { name: "Powtórz wczoraj · 1 posiłek" }).click();
  const today = page.getByTestId("diet-today");
  await expect(today.getByText("Owsianka")).toHaveCount(1);
  await expect(today.getByText("Zupa")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Powtórz wczoraj/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Ulubiony: Zupa" }).click();
  await page.getByRole("button", { name: "Popraw ulubione" }).click();
  await page.getByRole("button", { name: "Popraw Zupa" }).click();
  await page.getByLabel("Nazwa ulubionego").fill("Zupa pomidorowa");
  await page.getByLabel("Kalorie ulubionego (kcal)").fill("320");
  await page.getByLabel("Kalorie ulubionego (kcal)").press("Enter");
  await expect(page.getByTestId("favorite-edit")).toHaveCount(0);
  await page.getByRole("button", { name: "Gotowe", exact: true }).click();
  const favorites = page.getByTestId("diet-favorites");
  await expect(favorites).toContainText("320 kcal");
  await favorites.getByRole("button", { name: "Zapisz Zupa pomidorowa" }).click();
  await expect(today.getByText("Zupa pomidorowa")).toHaveCount(1);
});

test("CW5: odżywki jako CSV", async ({ page }) => {
  await page.getByRole("button", { name: /Dodaj kreatynę/ }).click();
  await expect(page.getByRole("button", { name: "Odżywki CSV" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Wzięte: Kreatyna" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Odżywki CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^notki-odzywki-\d{4}-\d{2}-\d{2}\.csv$/);
});
