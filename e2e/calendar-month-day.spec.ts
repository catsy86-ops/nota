import { test, expect } from "@playwright/test";

// Zmiana miesiąca przenosi wybrany dzień: panel dnia nie może zostać na dniu, którego terminów już nie wczytano.
test("zmiana miesiąca przenosi wybrany dzień, a termin z tego dnia jest w panelu", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 31, 8, 0));
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/kalendarz");
  const panel = page.locator("#calendar-day-panel");
  await expect(panel).toContainText("31 października");
  await page.getByRole("button", { name: "Następny miesiąc" }).click();
  await expect(panel).toContainText("30 listopada");

  await page.getByRole("button", { name: "Dodaj termin" }).click();
  await page.getByLabel("Treść nowej notatki z terminem").fill("Odbiór w listopadzie");
  await page.getByRole("button", { name: "Utwórz notatkę z terminem" }).click();
  await expect(panel).toContainText("Odbiór w listopadzie");

  await page.getByRole("button", { name: "Poprzedni miesiąc" }).click();
  await expect(panel).toContainText("30 października");
  await page.getByRole("button", { name: "Następny miesiąc" }).click();
  await expect(panel).toContainText("Odbiór w listopadzie");
});
