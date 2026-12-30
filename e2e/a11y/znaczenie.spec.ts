import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { TAGS } from "./shared";

// Faza 9: karta modelu „Szukanie po znaczeniu” (za flagą) w Ustawieniach — telefon i komputer, oba motywy.
for (const [size, viewport] of [["390", { width: 390, height: 844 }], ["1440", { width: 1440, height: 900 }]] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`a11y: karta modelu AI ${size} ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((t) => {
        localStorage.setItem("kaczy.tour.seen.v1", "1");
        localStorage.setItem("kaczy.features.v1", JSON.stringify({ meaningSearch: true }));
        localStorage.setItem("kaczy-theme", t);
        localStorage.setItem("kaczy.motion.v1", "reduced");
      }, theme);
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
      await page.goto("/?settings=ogolne");
      await page.getByRole("button", { name: /^Pokaż: włączone 1 z 6/ }).click();
      const card = page.getByTestId("meaning-model");
      await card.scrollIntoViewIfNeeded();
      await expect(card.getByRole("button", { name: /Pobierz model/ })).toBeVisible();
      const res = await new AxeBuilder({ page }).include('[data-testid="meaning-model"]').withTags(TAGS).analyze();
      for (const v of res.violations) console.log(`[a11y] model ${size} ${theme} | ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(res.violations.map((v) => v.id)).toEqual([]);
    });
  }
}
