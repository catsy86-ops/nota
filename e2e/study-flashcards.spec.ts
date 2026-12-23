import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { openLearn, waitForSaved } from "./helpers";

// Nauka (NA1–NA3): fiszka z samooceną, nowe pytania w „Na dziś”, podpowiedź przy często mylonym pytaniu.

test("fiszka jako nowe pytanie dnia; po czterech pomyłkach podpowiedź @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "quiz");
  });
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.goto("/praca");
  await openLearn(page, "Quiz");
  await page.getByTestId("open-custom-questions").click();
  const dialog = page.getByTestId("custom-questions");
  await dialog.getByRole("checkbox", { name: /^Fiszka/ }).click();
  await expect(dialog.getByLabel("Błędna odpowiedź 1")).toHaveCount(0);
  await dialog.getByLabel("Pytanie", { exact: true }).fill("Jaki spadek ma podejście DN50?");
  await dialog.getByLabel("Odpowiedź", { exact: true }).fill("2%");
  await dialog.getByRole("button", { name: "Dodaj pytanie" }).click();
  await expect(page.getByText("Dodano fiszkę do quizu")).toBeVisible();
  await dialog.getByRole("button", { name: "Zamknij", exact: true }).last().click();
  await expect(dialog).toBeHidden();
  await waitForSaved(page);

  // Własne pytanie idzie pierwsze z nowych na dziś.
  await page.getByTestId("new-per-day").selectOption("3");
  await expect(page.getByTestId("due-today")).toContainText("Nowe na dziś:");
  await page.getByRole("button", { name: "Ucz się nowych" }).click();

  const day = 24 * 60 * 60 * 1000;
  const start = new Date(2026, 9, 14, 12, 0).getTime();
  for (let n = 1; n <= 4; n++) {
    // Fiszka może wypaść w dowolnym miejscu rundy; pozostałe pytania: pierwsza odpowiedź.
    for (let guard = 0; guard < 10; guard++) {
      if (await page.getByRole("heading", { name: "Jaki spadek ma podejście DN50?" }).isVisible()) break;
      await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
      await page.getByRole("button", { name: /^(Dalej|Zobacz wynik)$/ }).click();
    }
    await expect(page.getByTestId("flash-answer")).toHaveCount(0);
    await page.getByRole("button", { name: "Pokaż odpowiedź" }).click();
    await expect(page.getByTestId("flash-answer")).toHaveText("2%");
    if (n === 1) {
      const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
    }
    await page.getByRole("button", { name: "Nie umiem" }).click();
    await expect(page.getByTestId("leech-hint")).toHaveCount(n === 4 ? 1 : 0);
    if (n === 4) break;
    // Koniec rundy, potem następny dzień: pomyłka wraca do powtórki.
    for (let guard = 0; guard < 10; guard++) {
      await page.getByRole("button", { name: /^(Dalej|Zobacz wynik)$/ }).click();
      if (await page.getByRole("region", { name: "Wynik rundy" }).isVisible()) break;
      await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
    }
    await waitForSaved(page);
    await page.clock.setFixedTime(start + n * day);
    await page.goto("/praca?powtorka=1");
    await expect(page.getByText(/^Pytanie 1 z /)).toBeVisible();
  }
  await expect(page.getByTestId("leech-hint")).toContainText("4 pomyłki");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
