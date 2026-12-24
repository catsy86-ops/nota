import { test, expect } from "@playwright/test";
import { SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// G4.1: „Koniec zmiany” z powiadomienia o końcu zmiany. Przy zamkniętej aplikacji worker otwiera
// `/grafik?akcja=shift-done&dzien=…`; aplikacja zapisuje koniec tak jak „Koniec zmiany teraz” i zdejmuje parametry.

test("przy zamkniętej aplikacji „Koniec zmiany” zapisuje koniec zmiany i czyści adres", async ({ page }) => {
  // Zmiana „Dzień” (06–14), zegar po jej końcu: odchylenie +30 min.
  await page.clock.setFixedTime(new Date(2026, 10, 6, 14, 30).getTime());
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, days: { "2026-11-06": { type: "d" } } }, "shift-end-seed");

  await page.goto("/grafik");
  // Znacznik zostawia service worker przy stuknięciu w powiadomienie.
  await page.evaluate(async () => { await (await caches.open("notki-push")).put("/__shift-action", new Response(JSON.stringify({ dayKey: "2026-11-06", at: Date.now() }))); });
  await page.goto("/grafik?akcja=shift-done&dzien=2026-11-06");
  await expect(page.getByText(/Zakończono zmianę/)).toBeVisible();
  await expect(page).not.toHaveURL(/akcja=/);
});

test("ten sam adres z obcego linku (bez znacznika) najpierw pyta", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 6, 14, 30).getTime());
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, days: { "2026-11-06": { type: "d" } } }, "shift-end-link");

  await page.goto("/grafik?akcja=shift-done&dzien=2026-11-06");
  await expect(page.getByText("Zapisać koniec zmiany teraz?")).toBeVisible();
  await expect(page.getByText(/Zakończono zmianę/)).toHaveCount(0);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText(/Zakończono zmianę/)).toBeVisible();
});

test("paleta poleceń poza Grafikiem: „Koniec zmiany teraz” przy trwającej zmianie (G1 planu rozwoju)", async ({ page }) => {
  // Zmiana „Dzień” (06–14), zegar w jej trakcie.
  await page.clock.setFixedTime(new Date(2026, 10, 6, 12, 0).getTime());
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, days: { "2026-11-06": { type: "d" } } }, "shift-palette-seed");

  await page.goto("/dzis");
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog");
  await palette.getByRole("option", { name: "Koniec zmiany teraz" }).click();
  await expect(page.getByText(/Zakończono zmianę/)).toBeVisible();
});

test("paleta bez trwającej zmiany nie pokazuje „Koniec zmiany teraz” poza Grafikiem", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 6, 20, 0).getTime());
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, days: { "2026-11-07": { type: "d" } } }, "shift-palette-none");

  await page.goto("/dzis");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog").getByRole("option").first()).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("option", { name: "Koniec zmiany teraz" })).toHaveCount(0);
});
