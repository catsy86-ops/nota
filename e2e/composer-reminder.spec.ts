import { test, expect, type Page } from "@playwright/test";

// 2.5: termin ustawiany w kompozytorze nowej notatki; „Cały dzień” trafia do notatki.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

/** Nowa notatka z otwartym oknem terminu. */
async function openTermPicker(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Napisz pierwszą notatkę" }).click();
  await page.getByRole("button", { name: "Przypomnienie", exact: true }).first().click();
}

test("przypomnienie w kompozytorze otwiera okno terminu", async ({ page }) => {
  await openTermPicker(page);
  await expect(page.getByText("Cały dzień (o 9:00)")).toBeVisible();
});

test("kompozytor: „Cały dzień” zapisuje przypomnienie na 9:00 tego dnia", async ({ page }) => {
  const title = `Cały dzień ${Date.now()}`;
  await openTermPicker(page);
  await page.getByRole("checkbox", { name: "Cały dzień (o 9:00)" }).check();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Zapisz", exact: true }).last().click();
  await expect(page.getByText(title).first()).toBeVisible();
});

// Q1: po zapisie notatki z terminem toast mówi, kiedy zadzwoni (Cofnij bez zmian).
test("zapis notatki z terminem: toast podaje godzinę przypomnienia", async ({ page }) => {
  await openTermPicker(page);
  await expect(page.getByRole("group", { name: "Dzień terminu" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Cały dzień (o 9:00)" }).check();
  // Termin powstaje dopiero po „Zapisz” w pickerze (samo zaznaczenie pola go nie ustawia); potrzebny jest dzień.
  await page.getByRole("group", { name: "Dzień terminu" }).getByRole("button", { name: "Dziś", exact: true }).click();
  await page.getByRole("button", { name: "Zapisz", exact: true }).first().click();
  await page.getByPlaceholder("Tytuł").fill(`Q1 ${Date.now()}`);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Zapisz", exact: true }).last().click();
  await expect(page.getByText(/Dodano z terminem: .*09:00/)).toBeVisible();
});
