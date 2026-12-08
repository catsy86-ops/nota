import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { openJournalTool } from "./helpers";

// P1.5 (plan Pracy 2026-12-08): axe (WCAG 2.2 AA) dla okien Pracy, których nie widzi `a11y.spec.ts`:
// arkusz wpisu, „Zakończ dzień”, karta raportu, Quiz w trakcie rundy i dymek „Jesteś przy budowie”.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function violations(page: Page, scope?: string): Promise<string[]> {
  let b = new AxeBuilder({ page }).withTags(TAGS);
  if (scope) b = b.include(scope);
  const r = await b.analyze();
  for (const v of r.violations) console.log(`[a11y] ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  return r.violations.map((v) => v.id);
}

test.use({ permissions: ["geolocation"], geolocation: { latitude: 52.22977, longitude: 21.01178, accuracy: 12 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.motion.v1", "reduced");
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
});

async function openEntry(page: Page): Promise<Locator> {
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByRole("button", { name: /^(Wpis|Dokończ wpis|Dodaj wpis)$/ }).first().click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

test("arkusz wpisu i dymek „Jesteś przy budowie”", async ({ page }) => {
  await page.goto("/praca");
  const sheet = await openEntry(page);
  expect(await violations(page, '[data-testid="journal-entry-sheet"]')).toEqual([]);

  await sheet.getByRole("button", { name: /^Dodaj budowę$/ }).click();
  await sheet.getByLabel("Inwestycja / adres").fill("Lipowa 5");
  await sheet.getByLabel("Inwestycja / adres").press("Enter");
  await sheet.getByRole("button", { name: "Tu jestem" }).click();
  await expect(sheet.getByTestId("journal-geo")).toContainText("Tu (±12 m)");
  await sheet.getByLabel("Co się dzieje?").fill("Montaż pionu");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await page.getByRole("button", { name: "Zapisz lokalizację budowy" }).click();
  await expect(page.getByText("Zapisano lokalizację budowy „Lipowa 5”")).toBeVisible();

  await page.evaluate(() => localStorage.setItem("kaczy.study.siteArrival.v1", "true"));
  await page.reload();
  await expect(page.getByText("Jesteś przy budowie „Lipowa 5”")).toBeVisible({ timeout: 15000 });
  expect(await violations(page, "[data-sonner-toast]")).toEqual([]);
});

test("Quiz w trakcie rundy", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Quiz" }).click().catch(() => undefined);
  const quiz = page.getByRole("region", { name: "Quiz" });
  await quiz.getByRole("button", { name: /Zacznij|Start|Rozpocznij/ }).first().click();
  await expect(quiz.getByRole("button", { name: "Przerwij rundę" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("„Zakończ dzień” i karta raportu", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 18, 30).getTime());
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: new Date(2026, 9, 14, 7, 40).getTime(), kind: "ok", topic: null, text: "Podejścia w łazience", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await openJournalTool(page, "end-day-open");
  const sheet = page.getByTestId("end-day");
  await expect(sheet.getByTestId("end-day-step")).toContainText("krok 1 z 4");
  expect(await violations(page, '[data-testid="end-day"]')).toEqual([]);

  await sheet.getByRole("button", { name: "Dalej" }).click();
  await sheet.getByRole("button", { name: "Otwórz raport" }).click();
  const report = page.getByTestId("journal-report");
  await expect(report).toContainText("Podejścia w łazience");
  expect(await violations(page, '[data-testid="journal-report"]')).toEqual([]);
});
