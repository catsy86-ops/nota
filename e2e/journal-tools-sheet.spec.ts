import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// W2.3 (plan „Praca w pracy”): narzędzia Dziennika w arkuszu „Narzędzia” z grupami zamiast przewijanego paska.
test.use({ isMobile: true, hasTouch: true });

test("„Narzędzia” w nagłówku Dziennika: grupy, kafel otwiera okno, bez naruszeń dostępności @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 60_000, kind: "ok", topic: null, text: "Podejścia", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");
  // Dawny pasek narzędzi zniknął spod filtra budów.
  await expect(journal.getByRole("group", { name: "Narzędzia dziennika" })).toHaveCount(0);

  await page.getByTestId("journal-tools-open").click();
  const sheet = page.getByTestId("journal-tools");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Dzień" }).getByRole("button")).toHaveText(["Zacznij dzień", "Zakończ dzień", "Zdjęcia z dnia", "Kilometrówka"]);
  await expect(sheet.getByRole("region", { name: "Materiał" })).toContainText("Auto");
  await expect(sheet.getByRole("region", { name: "Pieniądze" })).toContainText("Dla księgowej");
  const result = await new AxeBuilder({ page }).include("[data-testid=journal-tools]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  await sheet.getByTestId("mileage-open").click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("mileage-dialog")).toBeVisible();
});
