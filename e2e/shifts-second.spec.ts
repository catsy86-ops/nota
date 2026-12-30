import { test, expect, type Page } from "@playwright/test";
import { expectNoSideways, expectNoSidewaysIn, expectWholeValue, reloadWhenSaved, undoIn } from "./helpers";
import { SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// Grafik: druga zmiana w tym samym dniu, na telefonie 360 px. Zapis, odczyt po przeładowaniu, usunięcie z „Cofnij”.

// Pola godzin mierzone tak, jak widzi je telefon po polsku (24 h). Sam `locale` nie zmienia formatu pól przeglądarki,
// robi to dopiero `--lang`.
test.use({
  viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true,
  locale: "pl-PL", launchOptions: { args: ["--lang=pl-PL"] },
});

test.beforeEach(async ({ page }) => {
  // Miesiąc bez świąt (zob. shifts.spec.ts).
  await page.clock.setFixedTime(new Date("2026-10-07T10:00:00"));
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES });
});

const day = (page: Page) => page.getByRole("button", { name: /^8 [a-ząćęłńóśźż]+, [a-ząćęłńóśźż]+, / }).first();

/** Dzień ze zmianą „Dzień” (06–14) i otwarte jego szczegóły. */
async function openShiftDay(page: Page) {
  await day(page).click();
  await expect(day(page)).toHaveAccessibleName(/, Dzień/);
  await page.getByRole("radio", { name: "Szczegóły" }).click();
  await day(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("godziny w oknie dnia mieszczą się w polach, przy jednej i dwóch zmianach", async ({ page }, testInfo) => {
  const dialog = await openShiftDay(page);
  await dialog.getByRole("button", { name: "Dodaj drugą zmianę" }).click();
  const fields = dialog.locator('input[type="time"]');
  await expect(fields).toHaveCount(4);
  for (const field of await fields.all()) await expectWholeValue(field);
  await expectNoSidewaysIn(dialog);
  await dialog.screenshot({ path: testInfo.outputPath("okno-dnia-360.png") });
});

test("druga zmiana: zapis, odczyt po przeładowaniu, usunięcie z „Cofnij”", async ({ page }, testInfo) => {
  const dialog = await openShiftDay(page);
  await dialog.getByRole("button", { name: "Dodaj drugą zmianę" }).click();
  const second = dialog.getByRole("region", { name: "Druga zmiana" });
  await second.getByLabel("Od", { exact: true }).fill("16:00");
  await second.getByLabel("Do", { exact: true }).fill("20:00");
  await expect(second).toContainText("Razem tego dnia: 12 h");
  await dialog.getByRole("button", { name: "Zapisz dzień" }).click();
  await expect(dialog).toBeHidden();

  const summary = page.getByRole("region", { name: "Podsumowanie miesiąca" });
  await expect(summary).toContainText("12 h");
  await expectNoSideways(page);
  await page.screenshot({ path: testInfo.outputPath("grafik-dwie-zmiany-360.png") });

  await reloadWhenSaved(page);
  await expect(summary).toContainText("12 h");
  await page.getByRole("radio", { name: "Szczegóły" }).click();
  await day(page).click();
  await expect(second.getByLabel("Od", { exact: true })).toHaveValue("16:00");
  await expect(second.getByLabel("Do", { exact: true })).toHaveValue("20:00");

  // Usunięcie działa od razu i ma „Cofnij”.
  await second.getByRole("button", { name: "Usuń drugą zmianę" }).click();
  await expect(second).toHaveCount(0);
  await undoIn(page, "Usunięto drugą zmianę").click();
  await expect(second.getByLabel("Od", { exact: true })).toHaveValue("16:00");
  await second.getByRole("button", { name: "Usuń drugą zmianę" }).click();
  await expect(second).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await reloadWhenSaved(page);
  await expect(summary).toContainText("8 h");
  await expect(summary).not.toContainText("12 h");
  await page.getByRole("radio", { name: "Szczegóły" }).click();
  await day(page).click();
  await expect(dialog.getByRole("button", { name: "Dodaj drugą zmianę" })).toBeVisible();
  await expect(second).toHaveCount(0);
});
