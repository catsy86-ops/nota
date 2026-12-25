import { expect, test } from "@playwright/test";
import { reloadWhenSaved } from "./helpers";

/** Krok 1.2: poprawka zapisanego wpisu przeżywa gest wstecz i przeładowanie strony. */
test("niezapisana zmiana wpisu wraca po zamknięciu arkusza i po przeładowaniu", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 22, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [
      { id: "a", at: new Date(2026, 9, 22, 9, 5).getTime(), kind: "ok", topic: null, text: "Podejścia w kuchni", site: "Lipowa 5", checked: [], images: [] },
    ] }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const entry = page.locator("[data-journal-entry]").filter({ hasText: "Podejścia w kuchni" });
  const sheet = page.getByTestId("journal-entry-sheet");
  const text = sheet.getByLabel("Co się dzieje?");
  await entry.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Edytuj wpis" }).click();
  await text.fill("Podejścia w kuchni, zawór wymieniony");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("Zmiany wpisu nie są zapisane")).toBeVisible();

  await reloadWhenSaved(page);
  const notice = page.getByTestId("edit-draft-notice");
  await expect(notice).toContainText("zawór wymieniony");
  await notice.getByRole("button", { name: "Dokończ" }).click();
  await expect(text).toHaveValue("Podejścia w kuchni, zawór wymieniony");
  await sheet.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await expect(page.locator("[data-journal-entry]")).toContainText("zawór wymieniony");
});
