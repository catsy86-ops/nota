import { test, expect } from "@playwright/test";

// Słaby zasięg przy pierwszym otwarciu: część plików się nie pobiera. Dodatek znika po cichu, okno mówi o tym w dymku,
// a reszta aplikacji działa (wcześniej cały ekran zmieniał się w „Nie wczytała się część aplikacji”).
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("dodatki w tle bez sieci nie wyłączają aplikacji", async ({ page }) => {
  let blocked = 0;
  await page.route(/\/assets\/(SiteArrivalPrompt|DailyReportNudge|ShiftEveningNudge|StudyOverdueSync|AchievementToasts)-/, (route) => { blocked++; return route.abort("internetdisconnected"); });
  await page.goto("/");
  await expect.poll(() => blocked).toBeGreaterThanOrEqual(5);
  await page.getByText("Zapisz notatkę...").click();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nie wczytała się część aplikacji" })).toHaveCount(0);
});

test("okno, które się nie pobrało, mówi o tym w dymku, a widok zostaje", async ({ page }) => {
  await page.route(/\/assets\/SettingsDialog-/, (route) => route.abort("internetdisconnected"));
  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia", exact: true }).first().click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Nie wczytała się ta część aplikacji" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Notatki", level: 1 })).toBeVisible();
});
