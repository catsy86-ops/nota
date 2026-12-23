import { test, expect } from "@playwright/test";

// T5: „Nowy termin…” z palety działa nad dowolnym widokiem i zapisuje też sygnał „Wcześniej” (T1).
test("paleta: „Nowy termin…” tworzy notatkę z terminem bez zmiany widoku", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/skrzynka");
  await expect(page.getByRole("heading", { name: "Skrzynka", level: 1 }).first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").first().fill("nowy termin");
  await page.getByRole("option", { name: /Nowy termin…/ }).click();
  const dialog = page.getByRole("dialog", { name: "Nowy termin" });
  await dialog.getByLabel("Treść nowej notatki z terminem").fill("jutro 9:00 dentysta");
  await dialog.getByRole("button", { name: "1 h", exact: true }).click();
  await dialog.getByRole("button", { name: "Utwórz notatkę z terminem" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Nowy termin: jutro, 09:00")).toBeVisible();
  await expect(page).toHaveURL(/\/skrzynka/);
  await page.goto("/przypomnienia");
  await expect(page.getByText("dentysta").first()).toBeVisible();
});
