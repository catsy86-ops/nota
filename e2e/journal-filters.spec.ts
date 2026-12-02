import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// P4.1 Filtry osi i P4.3 kalendarz budowy: decyzje i roboty dodatkowe, etap budowy, „ze zdjęciami”; filtr przeżywa przeładowanie (sesja).
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12, 0).getTime());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const at = (h: number) => new Date(2026, 11, 2, h).getTime();
    const base = { topic: null, site: "Lipowa 5", checked: [], images: [] };
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { ...base, id: "a", at: at(8), kind: "ok", text: "Rozprowadzenie w łazience", stage: "woda" },
        { ...base, id: "b", at: at(9), kind: "note", text: "Stelaż 20 cm w lewo", decidedBy: "Pani Nowak" },
        { ...base, id: "c", at: at(10), kind: "note", text: "Dodatkowy zawór", extraWork: true, workAmount: 120 },
        { ...base, id: "d", at: at(11), kind: "ok", text: "Biały montaż", stage: "bialy" },
      ],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("filtry: Decyzje, Roboty dodatkowe, etap przy wybranej budowie; zostają po przeładowaniu", async ({ page }) => {
  await page.goto("/praca");
  const entries = page.locator("[data-journal-entry]");
  await expect(entries).toHaveCount(4);
  const kinds = page.getByRole("group", { name: "Rodzaj wpisu" });

  await kinds.getByRole("button", { name: "Decyzje" }).click();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText("Stelaż 20 cm w lewo");
  await kinds.getByRole("button", { name: "Roboty dodatkowe" }).click();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText("Dodatkowy zawór");
  await kinds.getByRole("button", { name: "Wszystkie", exact: true }).click();

  await page.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Lipowa 5" }).click();
  const siteFilters = page.getByTestId("journal-site-filters");
  await siteFilters.getByLabel("Etap").selectOption({ label: "Biały montaż" });
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText("Biały montaż");
  await siteFilters.getByRole("button", { name: "Ze zdjęciami" }).click();
  await expect(entries).toHaveCount(0);
  await siteFilters.getByRole("button", { name: "Ze zdjęciami" }).click();

  const axe = await new AxeBuilder({ page }).include("[data-testid=journal-site-filters]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.reload();
  await expect(page.getByTestId("journal-site-filters").getByLabel("Etap")).toHaveValue("bialy");
  await expect(page.locator("[data-journal-entry]")).toHaveCount(1);
});

test("kalendarz budowy (P4.3): dzień z decyzją, stuknięcie przewija oś do dnia", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Lipowa 5" }).click();
  const cal = page.getByTestId("site-calendar");
  await cal.getByRole("button", { name: "Kalendarz budowy" }).click();
  await expect(cal.getByTestId("site-calendar-month")).toHaveText("grudzień 2026");
  const day = cal.locator("[data-calendar-day='2026-12-02']");
  await expect(day).toHaveAttribute("aria-label", "2 — 4 wpisy, decyzja, roboty dodatkowe");
  await day.click();
  await expect(page.locator("[data-journal-day='2026-12-02']")).toBeFocused();
  const axe = await new AxeBuilder({ page }).include("[data-testid=site-calendar]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
