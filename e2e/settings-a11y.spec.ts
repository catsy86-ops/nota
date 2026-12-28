import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// Ustawienia na telefonie: axe (WCAG 2.2 AA) w każdej z sześciu zakładek okna.

test.use({ viewport: { width: 390, height: 844 } });

test("Ustawienia na 390 px: zakładki bez naruszeń axe", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ustawienia" }).click();
  const out: string[] = [];
  for (const tab of ["Wygląd", "Ogólne", "Praca", "Powiadomienia", "Kopia i dane", "Sync"]) {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForTimeout(600); // czas: wjazd treści zakładki — axe w trakcie liczy kontrast z półprzezroczystości
    const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    for (const v of r.violations) out.push(`${tab}: ${v.id} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
  }
  console.log(out.join("\n"));
  expect(out).toEqual([]);
});

test.describe("telefon z dotykiem", () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const width of [390, 360]) {
    test(`Ustawienia na ${width} px: sześć zakładek w dwóch rzędach, podpisy w swoich polach, cel dotyku 44 px, bez przewijania w bok`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
      await page.goto("/?settings=ogolne");
      const list = page.getByRole("dialog").getByRole("tablist").first();
      await expect(list.getByRole("tab", { name: "Ogólne" })).toHaveAttribute("data-state", "active");
      const m = await list.evaluate((el) => {
        const tabs = [...el.querySelectorAll<HTMLElement>("[role=tab]")];
        const text = tabs.map((t) => t.querySelector("span")!.getBoundingClientRect());
        return {
          rows: new Set(tabs.map((t) => Math.round(t.getBoundingClientRect().top))).size,
          // Odstęp między podpisami w jednym rzędzie.
          gaps: text.slice(1).map((r, i) => r.left - text[i].right).filter((g) => g > -20),
          // Napis w swoim polu: wcześniej „Kopia i dane” wychodziła poza nie i dotykała wybranej pigułki.
          inside: tabs.every((t, i) => text[i].left >= t.getBoundingClientRect().left && text[i].right <= t.getBoundingClientRect().right),
          sizes: tabs.flatMap((t) => [t.offsetWidth, t.offsetHeight]),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(m.inside).toBe(true);
      expect(Math.min(...m.gaps)).toBeGreaterThanOrEqual(12);
      expect(m.rows).toBe(2);
      expect(m.gaps).toHaveLength(4);
      expect(Math.min(...m.sizes)).toBeGreaterThanOrEqual(44);
      expect(m.overflow).toBeLessThanOrEqual(0);
    });
  }
});
