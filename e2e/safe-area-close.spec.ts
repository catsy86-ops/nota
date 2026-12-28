import { test, expect, type Page } from "@playwright/test";

// APK rysuje pod paskiem stanu (targetSdk 36). Przycisk × okna na cały ekran musi stać pod nim, nie pod zegarem.
const STATUS_BAR = 48;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function withStatusBar(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: STATUS_BAR, topMax: STATUS_BAR, bottom: 24, bottomMax: 24 } });
}

test("Ustawienia: „Zamknij” stoi pod paskiem stanu i zamyka okno", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await withStatusBar(page);
  await page.goto("/?settings=ogolne");
  const dialog = page.getByRole("dialog", { name: "Ustawienia" });
  const close = dialog.getByRole("button", { name: "Zamknij", exact: true });
  await expect(close).toBeVisible();
  await expect.poll(async () => (await close.boundingBox())!.y).toBeGreaterThanOrEqual(STATUS_BAR);
  // Nie nachodzi na pole szukania pod nagłówkiem.
  const box = (await close.boundingBox())!;
  const search = (await dialog.getByRole("searchbox", { name: "Szukaj w ustawieniach" }).boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(search.y);
  await page.screenshot({ path: process.env.SAFE_AREA_SHOT ?? "test-results/ustawienia-pasek-stanu.png" });
  await close.click();
  await expect(dialog).toBeHidden();
});
