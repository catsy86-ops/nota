import { test, expect } from "@playwright/test";

// D-1 (plan „Praca w pracy”): „Otwieraj na” — otwarcie z ikony (goły `/`) przenosi do wybranego działu,
// ale tylko raz na sesję: powrót do Notatek w tej samej karcie zostaje w Notatkach.
test("Otwieraj na: Praca — start w Pracy, potem `/` w tej samej sesji zostaje w Notatkach", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.startView.v1", JSON.stringify("study"));
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/praca$/);
  await expect(page.getByRole("heading", { name: "Praca", level: 1 })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
});

test("Otwieraj na: link do działu wygrywa z ustawieniem", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.startView.v1", JSON.stringify("study"));
  });
  await page.goto("/kalendarz");
  await expect(page).toHaveURL(/\/kalendarz$/);
});
