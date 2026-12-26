import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { inCard, openSection, waitForSaved, skipCompanyQuestion } from "./helpers";

// B3 planu branż: jednostka w cenniku robocizny przechodzi do wyceny i PDF-u, a „Moja stawka” ustawia stawkę budowy.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 3600_000, kind: "ok", topic: null, text: "Piony", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
});

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "przewijanie w bok").toBe(true);

async function openCard(page: Page) {
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  return page.getByTestId("site-card");
}

test("cennik w zł/m²: pozycja wchodzi do wyceny z jednostką i trafia do PDF-u @mobile", async ({ page }) => {
  await skipCompanyQuestion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?settings=ogolne");
  await page.getByLabel("Nazwa pozycji cennika").fill("Malowanie");
  await page.getByLabel("Cena w zł", { exact: true }).fill("25");
  await page.getByLabel("Cena za co").selectOption("m²");
  await page.getByRole("button", { name: "Dodaj pozycję" }).click();
  await expect(page.getByText(/^25 zł\/m² · /)).toBeVisible();
  await noSideScroll(page);
  await waitForSaved(page);

  const card = await openCard(page);
  await openSection(card, "Papiery");
  await card.getByRole("button", { name: "To zlecenie własne (fucha)" }).click();
  const job = card.getByTestId("site-job");
  await job.getByRole("button", { name: "Malowanie · 25 zł/m²" }).click();
  await expect(job.getByLabel("Jednostka")).toHaveValue("m²");
  await job.getByLabel("Ilość").fill("42,5");
  await job.getByRole("button", { name: "Dodaj", exact: true }).click();
  await expect(job.getByTestId("job-item")).toContainText("42,5 m² × 25 zł");
  await expect(job.getByTestId("job-total")).toHaveText("1062,50 zł");
  await noSideScroll(page);

  const download = page.waitForEvent("download");
  await job.getByRole("button", { name: "PDF wyceny" }).click();
  const file = await (await download).path();
  expect(readFileSync(file).subarray(0, 5).toString()).toBe("%PDF-");
});

test("„Moja stawka” liczy z zarobku, kosztów i płatnych godzin, a jedno stuknięcie ustawia stawkę budowy @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await openCard(page);
  await openSection(card, "Pieniądze");
  const panel = await inCard(card, "site-billing");
  await panel.getByRole("button", { name: /^Rozliczenie/ }).click();
  await panel.getByRole("button", { name: "Policz moją stawkę" }).click();
  const calc = panel.getByTestId("my-rate");
  await calc.getByLabel(/Twój zarobek/).fill("45");
  await expect(calc.getByTestId("my-rate-result")).toContainText("Sam koszt godziny");
  await calc.getByLabel(/Koszty firmy/).fill("2000");
  await calc.getByLabel(/Praca w miesiącu/).fill("160");
  await calc.getByLabel(/Z tego płaci klient/).fill("120");
  await expect(calc.getByTestId("my-rate-result")).toContainText("88,95");
  await noSideScroll(page);
  await calc.getByRole("button", { name: "Ustaw jako stawkę budowy" }).click();
  await expect(panel.getByLabel("Stawka godzinowa (zł/h)")).toHaveValue("88,95");
  await expect(panel.getByTestId("site-billing-summary")).toContainText("88,95 zł/h");
});
