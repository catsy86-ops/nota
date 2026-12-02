import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// P2.3 historia zmian wpisu: poprawka wpisu sprzed ponad 24 h zostawia poprzednią wersję, „edytowano D.MM” ją rozwija.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 12, 0).getTime());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const at = new Date(2026, 11, 1, 9, 5).getTime();
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at, added: at, kind: "ok", topic: null, text: "Pion w łazience", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("poprawka starego wpisu: znacznik „edytowano” i poprzednia treść", async ({ page }) => {
  await page.goto("/praca");
  const entry = page.locator("[data-journal-entry]");
  await expect(entry.getByTestId("journal-edited")).toHaveCount(0);

  await entry.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Edytuj wpis" }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await sheet.getByLabel("Co się dzieje?").fill("Pion w łazience i podejście pod umywalkę");
  await sheet.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(sheet).toHaveCount(0);

  const edited = entry.getByTestId("journal-edited");
  await expect(edited).toContainText("edytowano 3.12");
  await edited.click();
  await expect(edited).toHaveAttribute("aria-expanded", "true");
  const versions = entry.getByTestId("journal-versions");
  await expect(versions.getByRole("listitem")).toHaveCount(1);
  await expect(versions).toContainText("Pion w łazience");
  await expect(versions).not.toContainText("podejście");

  const axe = await new AxeBuilder({ page }).include("[data-journal-entry]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
