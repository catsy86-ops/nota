import { test, expect } from "@playwright/test";

// Punkt 5 planu na 30.12: zakładka Ustawień na telefonie ma najwyżej 5 ekranów, dopóki nic nie jest rozwinięte.
const SCREENS_MAX = 5;

test("każda zakładka Ustawień mieści się w 5 ekranach telefonu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  const lengths: Record<string, number> = {};
  for (const tab of ["wyglad", "ogolne", "praca", "powiadomienia", "kopia", "sync"]) {
    await page.goto(`/?settings=${tab}`);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { level: 3 }).first()).toBeVisible();
    await expect(dialog.locator("[data-settings-loading]")).toHaveCount(0);
    lengths[tab] = await dialog.evaluate((el) => Math.max(...[el, ...el.querySelectorAll("*")]
      .filter((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY)).map((x) => x.scrollHeight))) / 844;
  }
  console.log(Object.entries(lengths).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", "));
  for (const [tab, n] of Object.entries(lengths)) expect(n, tab).toBeLessThanOrEqual(SCREENS_MAX);
});
