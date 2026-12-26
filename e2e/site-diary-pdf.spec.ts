import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { inPapiery, skipCompanyQuestion } from "./helpers";

// P2.4 Dziennik budowy w PDF: okno z zakresem dni, podsumowanie, plik nazwany od budowy.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 12, 0).getTime());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { id: "a", at: at(1, 8), kind: "ok", topic: null, text: "Montaż pionu", site: "Lipowa 5", checked: [], images: [] },
        { id: "b", at: at(2, 9), kind: "note", topic: null, text: "Stelaż 20 cm w lewo", site: "Lipowa 5", checked: [], images: [], decidedBy: "Pani Nowak" },
        { id: "c", at: at(3, 10), kind: "ok", topic: null, text: "Podejścia", site: "Lipowa 5", checked: [], images: [] },
      ],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("dziennik budowy: zakres dni, podsumowanie i plik PDF", async ({ page }) => {
  await skipCompanyQuestion(page);
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();
  const card = page.getByTestId("site-card");
  await (await inPapiery(card)).getByTestId("site-diary-open").click();

  const dialog = page.getByTestId("site-diary");
  const summary = dialog.getByTestId("site-diary-summary");
  await expect(summary).toHaveText("1.12.2026 – 3.12.2026: 3 dni, 3 wpisy, 0 zdjęć.");
  await dialog.getByLabel("Od dnia").fill("2026-12-02");
  await expect(summary).toHaveText("2.12.2026 – 3.12.2026: 2 dni, 2 wpisy, 0 zdjęć.");
  await dialog.getByLabel("Do dnia").fill("2026-12-01");
  await expect(dialog.getByText("„Od” jest po „Do”")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Utwórz PDF" })).toBeDisabled();
  await dialog.getByLabel("Do dnia").fill("2026-12-03");

  const axe = await new AxeBuilder({ page }).include("[data-testid=site-diary]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  const download = page.waitForEvent("download", { timeout: 30000 });
  await dialog.getByRole("button", { name: "Utwórz PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Dziennik budowy - Lipowa 5.pdf");
  const fs = await import("node:fs");
  const bytes = fs.readFileSync((await file.path())!);
  expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  await expect(dialog).toHaveCount(0);
});
