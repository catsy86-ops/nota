import { test, expect } from "@playwright/test";

// A1: na telefonie widoki bez własnego pola szukania mają wejście do palety w nagłówku
// (lupa). Dolny pasek ma stałe pięć pozycji z „+” w środku (2.1). Widoki z polem szukania (Notatki) mają pole w treści.
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 28, 12, 0).getTime());
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("Grafik na telefonie: lupa w nagłówku otwiera paletę, w dolnym pasku nie ma „Szukaj”", async ({ page }) => {
  await page.goto("/grafik");
  const header = page.getByRole("button", { name: "Szukaj i polecenia" });
  await expect(header).toBeVisible();
  await header.click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  await expect(page.locator("[data-shell-nav]").getByRole("button", { name: "Szukaj", exact: true })).toHaveCount(0);
});

test("Notatki na telefonie: pole szukania jest w widoku, bez lupy w nagłówku", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Szukaj i polecenia" })).toHaveCount(0);
});

test("„+” stoi w środku dolnego paska w każdym dziale (2.1)", async ({ page }) => {
  for (const route of ["/", "/dzis", "/przypomnienia", "/kalendarz", "/grafik", "/praca", "/dlugi", "/cwiczenia"]) {
    await page.goto(route);
    const items = page.locator("[data-shell-nav] li");
    await expect(items, route).toHaveCount(5);
    // Środek w poziomie: wjazd paska jest pionowy, więc nie trzeba czekać na koniec animacji.
    const center = await items.nth(2).getByRole("button").evaluate((el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; });
    expect(Math.abs(center - 195), route).toBeLessThanOrEqual(1);
  }
});

test("pole szukania mówi, co przeszukuje (2.3)", async ({ page }) => {
  for (const [route, hint] of [["/przypomnienia", "Szukaj terminów…"], ["/skrzynka", "Szukaj w Skrzynce…"], ["/archiwum", "Szukaj w Archiwum…"]]) {
    await page.goto(route);
    await expect(page.locator("main").getByPlaceholder(hint)).toBeVisible();
  }
});
