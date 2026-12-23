import { test, expect, type Page } from "@playwright/test";

// Stała data: tytuł notatki dnia i znacznik godziny nie zależą od dnia uruchomienia.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 8, 28, 12, 0));
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

// Szablony (z „Notatką dnia”) są w rozwiniętym composerze.
async function openDailyNote(page: Page) {
  await page.getByRole("button", { name: "Zapisz notatkę..." }).click();
  await page.getByRole("button", { name: "Notatka dnia" }).click();
}

test("notatka dnia powstaje raz, a kolejne otwarcie dopisuje godzinę", async ({ page }) => {
  const title = "poniedziałek, 28 września";
  const cards = page.locator("[data-note-id]").filter({ hasText: title });

  await openDailyNote(page);
  // Otwiera się od razu w edytorze, z szablonem dziennika.
  const editor = page.locator("[data-note-id]").getByPlaceholder("Treść notatki...");
  await expect(editor).toHaveValue(/dziękuję/);

  await page.reload();
  await expect(cards).toHaveCount(1);

  await openDailyNote(page);
  await expect(editor).toHaveValue(/\*\*12:00\*\* $/);

  await page.reload();
  await expect(cards).toHaveCount(1); // bez duplikatu z tym samym tytułem
});

test("notatka dnia z własnego szablonu z rolą „Dzień” (N2)", async ({ page }) => {
  await page.getByRole("button", { name: "Zapisz notatkę..." }).click();
  await page.getByRole("button", { name: "Własny" }).click();
  const dialog = page.getByRole("dialog", { name: "Nowy szablon" });
  await dialog.getByLabel("Nazwa szablonu").fill("Mój dzień");
  await dialog.getByLabel("Tytuł notatki").fill("Dzień {{data_iso}}");
  await dialog.getByLabel("Treść").fill("Plan na {{dzień}}");
  await dialog.getByRole("radio", { name: "Dzień", exact: true }).click();
  await expect(dialog).toContainText("Każda nowa notatka dnia powstanie z tego szablonu.");
  await dialog.getByRole("button", { name: "Zapisz szablon" }).click();
  await page.getByRole("button", { name: "Notatka dnia" }).click();
  await expect(page.locator("[data-note-id]").getByPlaceholder("Treść notatki...")).toHaveValue(/Plan na poniedziałek/);
  await page.reload();
  await expect(page.locator("[data-note-id]").filter({ hasText: "Dzień 2026-09-28" })).toHaveCount(1);
});
