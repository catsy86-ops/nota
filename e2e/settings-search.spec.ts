import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { SETTINGS_INDEX } from "../src/lib/settingsIndex";

// U3.1: „Szukaj w ustawieniach” prowadzi do sekcji, także zwiniętej i na innej zakładce.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/?settings=wyglad");
  await expect(page.getByRole("dialog").getByRole("tab", { name: "Wygląd" })).toHaveAttribute("aria-selected", "true");
});

test("wynik otwiera właściwą zakładkę i przewija do sekcji", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  // Otwarcie okna nie stawia kursora w polu (na telefonie wysunęłoby klawiaturę).
  await expect(dialog.getByRole("tab", { name: "Wygląd" })).toBeFocused();
  await dialog.getByLabel("Szukaj w ustawieniach").fill("dyktowanie");
  await dialog.getByRole("button", { name: /Dyktowanie głosem/ }).click();
  await expect(dialog.getByRole("tab", { name: "Ogólne" })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("heading", { name: "Dyktowanie głosem" })).toBeInViewport();
  await expect(dialog.getByRole("heading", { name: "Dyktowanie głosem" })).toBeFocused();
  await expect(dialog.getByLabel("Szukaj w ustawieniach")).toHaveValue("");
});

test("sekcja w zwiniętym bloku rozwija się; bez polskich znaków też działa", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Szukaj w ustawieniach").fill("poswiata");
  await dialog.getByRole("button", { name: /Poświata/ }).click();
  await expect(dialog.getByRole("heading", { name: "Poświata" })).toBeInViewport();
});

test("wolno wczytywana zakładka: wynik czeka na nią, zamiast mówić, że nic tam nie ma", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route(/SyncSettings.*\.js/, async (route) => { await held; await route.continue(); });
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Szukaj w ustawieniach").fill("dodaj urządzenie");
  await dialog.getByRole("button", { name: /Dodaj urządzenie/ }).click();
  await expect(dialog.locator("[data-settings-loading]")).toBeVisible();
  await page.waitForTimeout(1500); // czas: dłużej niż 20 prób po 50 ms
  await expect(page.getByText("teraz nie ma tu nic do ustawienia")).toHaveCount(0);
  release();
  await expect(dialog.getByRole("heading", { name: "Mam już grupę" })).toBeFocused();
});

test("brak wyników ma komunikat, a Escape najpierw czyści pole", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("Szukaj w ustawieniach");
  await field.fill("qqqq");
  await expect(dialog.getByText("Nic nie pasuje")).toBeVisible();
  await field.press("Escape");
  await expect(field).toHaveValue("");
  await expect(dialog.getByRole("tab", { name: "Wygląd" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("wyniki na telefonie bez naruszeń axe", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("dialog").getByLabel("Szukaj w ustawieniach").fill("praca");
  await expect(page.getByTestId("settings-search-results").getByRole("button").first()).toBeVisible();
  const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test("każda pozycja spisu dostępna na komputerze prowadzi do miejsca w Ustawieniach", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("Szukaj w ustawieniach");
  const missing: string[] = [];
  // Sekcja jest tylko wtedy, gdy ma co pokazać — wtedy mówi o tym dymek.
  const conditional = ["Kopie dzienne na tym urządzeniu", "Miejsce na zdjęcia budów", "Nieużywane pliki"];
  for (const { title, only } of SETTINGS_INDEX) {
    // Tylko w APK albo przy własnym serwerze powiadomień: w tej przeglądarce wynik ma się nie pojawić.
    if (only === "native" || only === "push") {
      await field.fill(title);
      await expect(page.getByTestId("settings-search-results").getByText(title, { exact: true }), title).toHaveCount(0);
      continue;
    }
    await field.fill(title);
    const hit = page.getByTestId("settings-search-results").getByRole("button").filter({ has: page.getByText(title, { exact: true }) });
    if ((await hit.count()) === 0) { missing.push(`brak wyniku: ${title}`); continue; }
    await hit.first().click();
    const found = await expect.poll(() => page.evaluate(() => {
      const el = document.activeElement;
      return !!el?.closest('[role="dialog"]') && el.getAttribute("role") !== "tab" && el.tagName !== "BODY" && el.getAttribute("role") !== "dialog" && el.tagName !== "INPUT";
    }), { timeout: 2500 }).toBe(true).then(() => true, () => false);
    if (!found && !conditional.includes(title)) missing.push(title);
  }
  expect(missing).toEqual([]);
});
