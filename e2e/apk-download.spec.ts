import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// „Pobierz APK” obok instalacji PWA: okno z krokami i linkiem do najnowszego wydania; bez niego na iPhonie.
const URL_APK = "https://github.com/catsy86-ops/nota/releases/latest/download/notki.apk";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test.describe("Android", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" });

  test("„Więcej” → „Pobierz APK”: kroki, link i brak naruszeń axe", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation").getByRole("button", { name: "Więcej" }).click();
    await page.getByRole("button", { name: "Pobierz APK" }).click();
    const dialog = page.getByRole("dialog", { name: "NOTKI na Androida" });
    await expect(dialog.getByRole("link", { name: "Pobierz APK" })).toHaveAttribute("href", URL_APK);
    await expect(dialog.getByRole("button", { name: "Zrób kopię" })).toBeVisible();
    await expect(dialog.getByText("osobną pamięć")).toBeVisible();
    await page.waitForTimeout(400); // czas: wjazd okna — axe w trakcie liczy kontrast z półprzezroczystości
    const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });

  test("baner instalacji: „APK” obok „Zainstaluj NOTKI”, bez przewijania w bok", async ({ page }) => {
    await page.addInitScript(() => {
      const old = Date.now() - 10 * 86_400_000;
      localStorage.setItem("kaczy-notes-data", JSON.stringify([1, 2, 3, 4].map((n) => ({ id: `n${n}`, title: `Notatka ${n}`, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], priority: "none", checklist: [], folderId: null, order: n, images: [], reminder: null, createdAt: old + n * 86_400_000, updatedAt: old + n * 86_400_000 }))));
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Zainstaluj NOTKI/ })).toBeVisible();
    await page.getByRole("button", { name: "Pobierz APK" }).click();
    await expect(page.getByRole("dialog", { name: "NOTKI na Androida" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("iPhone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("bez przycisku APK", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation").getByRole("button", { name: "Więcej" }).click();
    await expect(page.getByRole("button", { name: "Zainstaluj" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pobierz APK" })).toHaveCount(0);
  });
});

test("komputer: wiersz w Narzędziach otwiera to samo okno", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Narzędzia" }).click();
  await page.getByRole("button", { name: "Pobierz na Androida (APK)" }).click();
  await expect(page.getByRole("dialog", { name: "NOTKI na Androida" }).getByRole("link", { name: "Pobierz APK" })).toHaveAttribute("href", URL_APK);
});
