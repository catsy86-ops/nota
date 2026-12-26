import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// B3.1 Minutnik próby szczelności: start z ciśnieniem i czasem, odczyty, powrót po zamknięciu okna i przeładowaniu
// (licznik od zapisanego startu), alert na koniec czasu, inne wpisy w trakcie próby (1.7), wynik w protokole.

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 9, 22, 12, 0) });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [] }));
  });
  await page.setViewportSize({ width: 390, height: 844 });
});

async function openTimer(page: Page) {
  const sheet = page.getByTestId("journal-entry-sheet");
  if (!(await sheet.isVisible())) await page.getByRole("button", { name: /^(Wpis|Dokończ wpis|Dodaj wpis)$/ }).click();
  if (!(await sheet.getByTestId("pressure-test").isVisible())) {
    await sheet.getByRole("button", { name: "+ Próba" }).click();
    await sheet.getByRole("button", { name: "Dodaj protokół próby szczelności" }).click();
  }
  await sheet.getByRole("button", { name: /^Minutnik/ }).click();
  return page.getByTestId("pressure-test-timer");
}

test("minutnik: start, odczyt, powrót po przeładowaniu, alert, zapis wpisu w trakcie i wynik w protokole", async ({ page }) => {
  await page.goto("/praca");
  const sheetOpen = page.getByRole("button", { name: /^(Wpis|Dodaj wpis)$/ });
  await sheetOpen.click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await sheet.getByLabel("Co się dzieje?").fill("Próba pionu wody");
  let timer = await openTimer(page);

  // Walidacja: zły czas nie startuje próby.
  await timer.getByTestId("timer-minutes").fill("abc");
  await timer.getByTestId("timer-start").click();
  await expect(timer.getByTestId("timer-error")).toContainText("Wpisz czas próby");

  await timer.getByRole("button", { name: "30 min" }).click();
  await timer.getByTestId("timer-start-bar").fill("6");
  await timer.getByTestId("timer-start").click();
  await expect(timer.getByTestId("timer-clock")).toHaveText("30:00");
  const axe = await new AxeBuilder({ page }).include("[data-testid='pressure-test-timer']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  await page.clock.runFor("15:00");
  await expect(timer.getByTestId("timer-clock")).toHaveText("15:00");
  await timer.getByTestId("timer-reading").fill("5,95");
  await timer.getByTestId("timer-add-reading").click();
  await expect(timer.getByTestId("pressure-chart")).toBeVisible();

  // Zamknięcie okna i przeładowanie strony: licznik liczy się od zapisanego startu.
  await page.keyboard.press("Escape");
  await expect(timer).toHaveCount(0);
  await expect(sheet.getByTestId("timer-badge")).toHaveText(/^· (15:00|14:[3-5]\d)$/); // minutnik odlicza w dół, a zegar Playwrighta płynie dalej — pod obciążeniem mija kilka sekund
  await page.reload();
  await page.getByRole("button", { name: "Dokończ wpis" }).click();
  await expect(sheet.getByTestId("timer-badge")).toHaveText(/^· 1[4-6]:\d\d$/); // po przeładowaniu licznik liczy od zapisanego startu

  // 1.7: wpis zapisuje się bez próby, a ona biegnie dalej na karcie; w tym czasie wchodzi zwykły wpis.
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toHaveCount(0);
  const card = page.getByTestId("running-test");
  await expect(card).toContainText("Lipowa 5");
  await expect(card.getByTestId("running-test-clock")).toHaveText(/^1[4-6]:\d\d$/);
  await page.getByRole("button", { name: /^(Wpis|Dodaj wpis)$/ }).click();
  await expect(sheet.getByTestId("pressure-test")).toHaveCount(0);
  await sheet.getByLabel("Co się dzieje?").fill("Kucie bruzdy w kuchni");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("[data-journal-entry]")).toHaveCount(2);
  const cardAxe = await new AxeBuilder({ page }).include("[data-testid='running-test']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(cardAxe.violations.map((v) => v.id)).toEqual([]);

  // Koniec czasu: alert (przewijamy tuż za koniec — toast żyje 15 s i nie może zniknąć w trakcie przewijania).
  await page.clock.runFor("15:01");
  await expect(page.getByText("Próba szczelności: czas minął").first()).toBeVisible();
  await card.getByRole("button", { name: "Wpisz wynik" }).click();
  timer = page.getByTestId("pressure-test-timer");
  await expect(timer.getByTestId("timer-clock")).toHaveText("Czas minął");

  // Wynik: ciśnienie końcowe → spadek, czas, „Nieszczelna”, wykres i odczyty w protokole.
  await timer.getByTestId("timer-finish").click();
  await timer.getByTestId("timer-reading").fill("5,9");
  await timer.getByTestId("timer-finish").click();
  await expect(timer).toHaveCount(0);
  await expect(card).toHaveCount(0);

  // Wynik trafił do wpisu, z którego próba wyszła, a zwykły wpis został bez protokołu.
  await expect(page.locator("[data-journal-entry]")).toHaveCount(2);
  const entry = page.locator("[data-journal-entry]").filter({ hasText: "Próba pionu wody" });
  await expect(entry.getByTestId("journal-test")).toContainText("nieszczelna");
  await expect(entry.getByTestId("journal-test-readings")).toHaveText(/^Odczyty: 0 min 6 bar → 15 min 5,95 bar → 30(,\d+)? min 5,9 bar$/);
});

test("minutnik: „Przerwij próbę” kasuje start i odczyty, a protokół zostaje", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("button", { name: /^(Wpis|Dodaj wpis)$/ }).click();
  const timer = await openTimer(page);
  await timer.getByTestId("timer-start").click();
  await expect(timer.getByTestId("timer-clock")).toHaveText("30:00");
  await timer.getByTestId("timer-cancel").click();
  await expect(timer.getByTestId("timer-start")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("journal-entry-sheet").getByTestId("pressure-test")).toBeVisible();
  await expect(page.getByTestId("journal-entry-sheet").getByTestId("timer-badge")).toHaveCount(0);
});

test("minutnik: koniec przed czasem pyta o potwierdzenie (audyt UI #30)", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("button", { name: /^(Wpis|Dodaj wpis)$/ }).click();
  const timer = await openTimer(page);
  await timer.getByTestId("timer-start-bar").fill("6");
  await timer.getByTestId("timer-start").click();
  await expect(timer.getByTestId("timer-clock")).toHaveText(/^(30:00|29:\d\d)$/);
  await timer.getByTestId("timer-finish").click();
  await timer.getByTestId("timer-reading").fill("6");
  await timer.getByTestId("timer-finish").click();
  await expect(page.getByText("Próba jeszcze trwa")).toBeVisible();
  await expect(timer).toBeVisible();
  await page.getByRole("button", { name: "Zakończ mimo to" }).click();
  await expect(timer).toHaveCount(0);
});
