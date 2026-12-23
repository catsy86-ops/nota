import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// P2.6 Pogoda we wpisie: po włączeniu w Ustawieniach wpis na budowie z lokalizacją dostaje temperaturę i opad z godziny
// wpisu. Open-Meteo podstawione (`page.route`) — test nie wychodzi do sieci i sprawdza, co wysyłamy.
test.use({ permissions: ["geolocation"], geolocation: { latitude: 52.229676, longitude: 21.012229, accuracy: 12 } });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 2, 9, 30).getTime());
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("włączona pogoda: wpis dostaje temperaturę i opad; zapytanie ze współrzędnymi zaokrąglonymi do 0,05°", async ({ page }) => {
  const asked: URL[] = [];
  await page.route("https://api.open-meteo.com/**", async (route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    const [y, m, d] = (url.searchParams.get("start_date") ?? "").split("-").map(Number);
    const start = new Date(y, m - 1, d).getTime() / 1000;
    const time = Array.from({ length: 24 }, (_, i) => start + i * 3600);
    await route.fulfill({ json: { hourly: { time, temperature_2m: time.map(() => 4.5), precipitation: time.map(() => 0.3) } } });
  });

  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByRole("button", { name: /^(Wpis|Dokończ wpis|Dodaj wpis)$/ }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await sheet.getByRole("button", { name: /^Dodaj budowę$/ }).click();
  await sheet.getByLabel("Inwestycja / adres").fill("Lipowa 5");
  await sheet.getByLabel("Inwestycja / adres").press("Enter");
  await sheet.getByRole("button", { name: "Tu jestem" }).click();
  await expect(sheet.getByTestId("journal-geo")).toContainText("Tu (±12 m)");
  await sheet.getByLabel("Co się dzieje?").fill("Wykop pod przyłącze");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await page.getByRole("button", { name: "Zapisz lokalizację budowy" }).click();
  await expect(page.getByText("Zapisano lokalizację budowy „Lipowa 5”")).toBeVisible();
  // Wyłączone (domyślnie) — nic nie wychodzi.
  await expect(page.locator("[data-journal-entry]").getByTestId("journal-weather")).toHaveCount(0);
  expect(asked).toEqual([]);

  await page.evaluate(() => localStorage.setItem("kaczy.study.weather.v1", "true"));
  // Godzina wpisu musi się skończyć (opad to suma godziny) — po 3 h pogoda już się pobiera.
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12, 30).getTime());
  // Pod obciążeniem przeładowanie bywa przerwane (ERR_ABORTED) trwającą jeszcze nawigacją — jedno ponowienie.
  await page.reload().catch(() => page.reload());
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.locator("[data-journal-entry]").getByTestId("journal-weather")).toHaveText("Pogoda (model Open-Meteo): 4,5°C · 0,3 mm");
  expect(asked).toHaveLength(1);
  expect(asked[0].searchParams.get("latitude")).toBe("52.25");
  expect(asked[0].searchParams.get("longitude")).toBe("21");
  const axe = await new AxeBuilder({ page }).include("[data-journal-entry]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
