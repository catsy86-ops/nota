import { test, expect } from "@playwright/test";
import { SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// Osobny plik, bez wspólnego seedu z shifts.spec.ts: migracja starego zapisu idzie raz na urządzenie, więc drugi
// seed w tym samym teście był pomijany, gdy pierwszy zdążył trafić do IndexedDB (porażka zależna od tempa).
test.beforeEach(async ({ page }) => {
  // Stały miesiąc bez świąt — jak w shifts.spec.ts.
  await page.clock.setFixedTime(new Date("2026-10-07T10:00:00"));
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

/** Okno „Ustawienia grafiku” — pola rozliczenia nie siedzą już w podsumowaniu. */
async function openSettings(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Ustawienia grafiku" }).click();
  const dialog = page.getByRole("dialog", { name: "Ustawienia grafiku" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("bez rodzajów zmian widać, jak zacząć", async ({ page }) => {
  await withLegacyShifts(page, { types: [] });
  const empty = page.getByRole("region", { name: "Brak rodzajów zmian" });
  await expect(empty).toBeVisible();
  await empty.getByRole("button", { name: "Przywróć startowe" }).click();
  await expect(empty).toHaveCount(0);
  // Przywrócone startowe zaczynają od Urlopu, nie od dawnej Dniówki.
  await expect(page.getByRole("radio", { name: /Urlop/ })).toHaveAttribute("aria-checked", "true");
});

test("stary grafik z localStorage przechodzi do nowego zapisu i przeżywa odświeżenie", async ({ page }) => {
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, days: { "2026-10-05": { type: "n", note: "stare" } }, hourlyRate: 40 });
  const day = page.getByRole("button", { name: /^5 [a-ząćęłńóśźż]+, [a-ząćęłńóśźż]+, Noc.*notatka: stare/ }).first();
  await expect(day).toBeVisible();
  await page.reload();
  await expect(day).toBeVisible();
  await expect((await openSettings(page)).getByLabel("Stawka za godzinę")).toHaveValue("40");
});
