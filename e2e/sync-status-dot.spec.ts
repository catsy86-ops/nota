import { test, expect } from "@playwright/test";

// 2.4: kropka stanu synchronizacji w nagłówku — tylko gdy urządzenie jest w grupie; stuknięcie otwiera Sync.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("bez grupy nie ma kropki", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Synchronizacja:/ })).toHaveCount(0);
});

test("4.10: bez grupy „Offline” jest w nagłówku, nie na treści, i otwiera stan zapisu", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Więcej/ })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  const badge = page.locator(".app-header").getByRole("button", { name: /^Offline:/ });
  await expect(badge).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await context.setOffline(false);
  await expect(badge).toHaveCount(0);
});

test("w grupie jest kropka; stuknięcie otwiera Ustawienia na karcie Synchronizacja", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.sync.v1", JSON.stringify({ enabled: true, code: "ABCD2345EFGH", signaling: [], legacyRoom: false, shortCodeDropped: false }));
  });
  await page.goto("/");
  const dot = page.getByRole("button", { name: /^Synchronizacja:/ });
  await expect(dot).toBeVisible();
  await dot.click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Urządzenia w grupie" })).toBeVisible();
});

test("Q4.1: jeden wskaźnik — napis w nagłówku, offline z godziną, pigułka zapisu nie powtarza synchronizacji", async ({ page, context }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.sync.v1", JSON.stringify({ enabled: true, code: "ABCD2345EFGH", signaling: [], legacyRoom: false, shortCodeDropped: false }));
  });
  await page.goto("/");
  const dot = page.getByRole("button", { name: /^Synchronizacja:/ });
  await expect(dot).toBeVisible();
  await expect(page.getByText("Łączenie z urządzeniami…")).toHaveCount(0);
  await context.setOffline(true);
  await expect(dot).toHaveAttribute("data-tone", "offline");
  await expect(dot).toContainText(/Offline od \d\d:\d\d/);
  // Okno Ustawień ładuje się osobnym plikiem — bez service workera w teście tylko z siecią.
  await context.setOffline(false);
  await dot.click();
  await expect(page.getByRole("dialog").getByTestId("sync-format")).toContainText("Format danych");
});

test("3.4: martwy serwer — „Serwer nie odpowiada”, a „Przenieś plikiem” prowadzi do zapisu pliku", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.sync.v1", JSON.stringify({ enabled: true, code: "ABCD2345EFGH", signaling: ["ws://127.0.0.1:9"], legacyRoom: false, shortCodeDropped: false }));
  });
  await page.goto("/");
  const dot = page.getByRole("button", { name: "Synchronizacja: serwer nie odpowiada", exact: false });
  await expect(dot).toBeVisible({ timeout: 40_000 });
  await dot.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Serwer nie odpowiada", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Przenieś plikiem" }).click();
  await expect(dialog.getByRole("button", { name: "Zapisz plik synchronizacji" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Zapisz plik synchronizacji" })).toBeInViewport();
});
