import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.clock.setFixedTime(new Date(2026, 8, 10, 12, 0));
  await page.goto("/");
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("Terminy: „Nowy termin” z datą i godziną tworzy notatkę z przypomnieniem", async ({ page }) => {
  await page.getByRole("button", { name: "Terminy" }).first().click();
  await page.getByRole("button", { name: "Nowy termin" }).first().click();

  const dialog = page.getByRole("dialog", { name: "Nowy termin" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Treść nowej notatki z terminem").fill("Wizyta u lekarza");
  // Dzień i godzina z kalendarza/pól, nie z języka naturalnego.
  await dialog.getByLabel("Dzień przypomnienia").fill("2026-09-15");
  await dialog.getByLabel("Godzina przypomnienia").fill("14:30");
  await dialog.getByRole("button", { name: "Utwórz notatkę z terminem" }).click();

  await expect(dialog).toBeHidden();
  const card = page.locator("[data-note-id-wrap]", { hasText: "Wizyta u lekarza" });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("15");
  await expect(card).toContainText("14:30");
});

test("powtarzanie „od wykonania”: zaległy termin czeka, a „Gotowe” liczy dni od dziś (T2)", async ({ page }) => {
  await page.getByRole("button", { name: "Terminy" }).first().click();
  await page.getByRole("button", { name: "Nowy termin" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nowy termin" });
  await dialog.getByLabel("Treść nowej notatki z terminem").fill("co 10 dni od wykonania 15:00 filtr wody");
  await dialog.getByRole("button", { name: "Utwórz notatkę z terminem" }).click();
  await expect(dialog).toBeHidden();
  const card = page.locator("[data-note-id-wrap]", { hasText: "filtr wody" });
  await expect(card).toHaveCount(1);

  // Pięć dni po pierwszym terminie nadal jest jeden zaległy termin.
  await page.clock.setFixedTime(new Date(2026, 8, 16, 12, 0));
  await page.reload();
  await page.getByRole("button", { name: "Terminy" }).first().click();
  await card.getByRole("button", { name: /^Gotowe/ }).first().click();
  await expect(card).toContainText("26");
});

test("4.3: okno mówi, kiedy przyjdzie powiadomienie, i zapisuje termin razem z plikiem do kalendarza", async ({ page }) => {
  await page.getByRole("button", { name: "Terminy" }).first().click();
  await page.getByRole("button", { name: "Nowy termin" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nowy termin" });
  await expect(dialog.getByTestId("reach-hint")).toContainText(/Powiadomienie przyjdzie tylko przy otwartej aplikacji|Powiadomienia są zablokowane/);
  const toCalendar = dialog.getByRole("button", { name: /^Zapisz i dodaj do kalendarza/ });
  await expect(toCalendar).toBeDisabled();
  await dialog.getByLabel("Treść nowej notatki z terminem").fill("Wizyta u lekarza");
  await dialog.getByLabel("Dzień przypomnienia").fill("2026-09-15");
  await dialog.getByLabel("Godzina przypomnienia").fill("14:30");
  const [file] = await Promise.all([page.waitForEvent("download"), toCalendar.click()]);
  await expect(dialog).toBeHidden();
  const ics = readFileSync(await file.path(), "utf8");
  expect(ics).toContain("SUMMARY:Wizyta u lekarza");
  expect(ics).toContain("DTSTART:20260915T143000");

  // Ponowna zmiana z karty: plik ma ten sam identyfikator i nową godzinę, więc kalendarz poprawi wpis zamiast go powielić.
  const card = page.locator("[data-note-id-wrap]", { hasText: "Wizyta u lekarza" });
  await page.getByRole("button", { name: "Notatki", exact: true }).first().click();
  await card.locator("button.stamp-tag").click();
  const picker = page.getByRole("dialog").last();
  await picker.getByRole("button", { name: "15:00", exact: true }).click();
  const [again] = await Promise.all([page.waitForEvent("download"), picker.getByRole("button", { name: /^Zapisz i dodaj do kalendarza/ }).click()]);
  const second = readFileSync(await again.path(), "utf8");
  expect(second).toContain("DTSTART:20260915T150000");
  expect(/^UID:.*$/m.exec(second)![0]).toBe(/^UID:.*$/m.exec(ics)![0]);
  await expect(card).toContainText("15:00");
});
