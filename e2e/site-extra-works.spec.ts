import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { inCard, openJournalTool } from "./helpers";

// P2.1 roboty dodatkowe z akceptacją klienta (podpis, zgoda SMS) i P2.2 decyzja inwestora — z karty budowy do dziennika.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 86_400_000, kind: "ok", topic: null, text: "Montaż", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("roboty dodatkowe: dodanie, podpis klienta, pozycja w dzienniku; decyzja inwestora", async ({ page }) => {
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();

  const works = await inCard(page, "site-extra-works");
  await works.getByLabel("Opis robót dodatkowych").fill("Dodatkowy zawór pod zlewem");
  await works.getByLabel(/Kwota robót dodatkowych/).fill("180");
  await works.getByRole("button", { name: "Dodaj roboty dodatkowe" }).click();
  await expect(works.locator("[data-extra-work=waiting]")).toContainText("180 zł");

  await works.getByRole("button", { name: "Podpis klienta" }).click();
  const sign = page.getByTestId("extra-work-sign");
  await expect(sign.getByTestId("signature-pad")).toBeVisible();
  await page.waitForTimeout(400); // czas: okno wjeżdża animacją — pozycja pola musi być już stała
  const box = await sign.getByTestId("signature-pad").boundingBox();
  if (!box) throw new Error("brak pola podpisu");
  await page.mouse.move(box.x + 30, box.y + 100);
  await page.mouse.down();
  for (const [dx, dy] of [[60, -40], [100, 10], [150, -30], [220, 5]]) await page.mouse.move(box.x + dx, box.y + 100 + dy, { steps: 4 });
  await page.mouse.up();
  await sign.getByRole("button", { name: "Zapisz podpis" }).click();
  await expect(works.locator("[data-extra-work=accepted]")).toContainText("podpis");
  const axe = await new AxeBuilder({ page }).include("[data-testid=site-extra-works]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  const decide = await inCard(page, "site-decision-open");
  await decide.click();
  const dialog = page.getByTestId("site-decision");
  await dialog.getByLabel("Co ustalono").fill("Stelaż WC 20 cm w lewo");
  await dialog.getByLabel("Kto zdecydował").fill("Pani Nowak");
  await dialog.getByRole("button", { name: "Zapisz decyzję" }).click();
  await expect(page.getByText("Zapisano decyzję: Pani Nowak")).toBeVisible();

  await page.keyboard.press("Escape");
  const journal = page.getByTestId("study-journal");
  await expect(journal.getByTestId("journal-extra-work")).toHaveText("180 zł · PODPISANE");
  await expect(journal.getByTestId("journal-decision")).toHaveText("DECYZJA · Pani Nowak");
});

test("fucha: roboty dodatkowe w zleceniu, podpis i „Z robót dodatkowych” do wyceny", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const list = page.getByTestId("jobs-dialog");
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(list).toBeVisible({ timeout: 1000 });
  }).toPass();
  await list.getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Kowalski kran");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const job = page.getByTestId("site-card").getByTestId("site-job");

  const works = job.getByTestId("site-extra-works");
  await works.getByLabel("Opis robót dodatkowych").fill("Wymiana zaworu");
  await works.getByLabel(/Kwota robót dodatkowych/).fill("120");
  await works.getByRole("button", { name: "Dodaj roboty dodatkowe" }).click();
  await expect(job.getByTestId("quote-from-extra-works")).toHaveCount(0); // bez akceptacji nie ma czego przenosić

  await works.getByRole("button", { name: "Podpis klienta" }).click();
  const sign = page.getByTestId("extra-work-sign");
  await expect(sign.getByTestId("signature-pad")).toBeVisible();
  await page.waitForTimeout(400); // czas: okno wjeżdża animacją — pozycja pola musi być już stała
  const box = await sign.getByTestId("signature-pad").boundingBox();
  if (!box) throw new Error("brak pola podpisu");
  await page.mouse.move(box.x + 30, box.y + 100);
  await page.mouse.down();
  for (const [dx, dy] of [[60, -40], [100, 10], [150, -30], [220, 5]]) await page.mouse.move(box.x + dx, box.y + 100 + dy, { steps: 4 });
  await page.mouse.up();
  await sign.getByRole("button", { name: "Zapisz podpis" }).click();
  await expect(works.locator("[data-extra-work=accepted]")).toContainText("podpis");

  await job.getByTestId("quote-from-extra-works").click();
  await expect(job.getByTestId("job-item")).toContainText("Roboty dodatkowe: Wymiana zaworu");
  await expect(page.getByText("Dodano z robót dodatkowych: 1 pozycja")).toBeVisible();
});
