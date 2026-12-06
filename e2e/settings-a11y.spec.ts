import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// Ustawienia na telefonie: axe (WCAG 2.2 AA) w każdej z czterech zakładek okna.

test.use({ viewport: { width: 390, height: 844 } });

test("Ustawienia na 390 px: zakładki bez naruszeń axe", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ustawienia" }).click();
  const out: string[] = [];
  for (const tab of ["Wygląd", "Ogólne", "Kopia i dane", "Sync"]) {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForTimeout(600); // czas: wjazd treści zakładki — axe w trakcie liczy kontrast z półprzezroczystości
    const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    for (const v of r.violations) out.push(`${tab}: ${v.id} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
  }
  console.log(out.join("\n"));
  expect(out).toEqual([]);
});
