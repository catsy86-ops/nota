import { test, expect } from "@playwright/test";

// D-2 (plan „Praca w pracy”): ukryta Nauka — bez zakładki, bez licznika tematów w Dzienniku, zapamiętany Quiz wraca na Budowę.
test("ukryta Nauka: zakładki bez Nauki, Dziennik bez licznika tematów", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.learnShown.v1", "false");
    localStorage.setItem("kaczy.study.tab.v1", "quiz");
  });
  await page.goto("/praca");
  await expect(page.getByRole("tab", { name: "Budowa" })).toHaveAttribute("data-state", "active");
  await expect(page.getByRole("tab", { name: "Nauka" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.getByTestId("study-journal")).toBeVisible();
  await expect(page.getByTestId("mastery-count")).toHaveCount(0);
});

test("Nauka domyślnie widoczna", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/praca");
  await expect(page.getByRole("tab", { name: "Nauka" })).toBeVisible();
});
