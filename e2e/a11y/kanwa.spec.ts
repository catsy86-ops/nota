import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { seedNotes } from "../helpers";
import { TAGS } from "./shared";

// Faza 8: kanwa (za flagą) — pusta, z kartami i zaznaczoną kartą (pasek kolorów), na telefonie i komputerze, w obu motywach.
for (const [size, viewport] of [["390", { width: 390, height: 844 }], ["1440", { width: 1440, height: 900 }]] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`a11y: Kanwa ${size} ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      // Jak `a11yViewSuite`: ograniczony ruch — axe nie mierzy kontrastu w połowie animacji (dymki, przejścia).
      await page.addInitScript((t) => { localStorage.setItem("kaczy.features.v1", JSON.stringify({ canvasBoard: true })); localStorage.setItem("kaczy-theme", t); localStorage.setItem("kaczy.motion.v1", "reduced"); }, theme);
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
      await seedNotes(page, [{ id: "n1", title: "Rury PEX", content: "16 i 20 mm", color: "default", pinned: false, archived: false, labels: [], createdAt: 1, updatedAt: 1 }]);
      await page.goto("/kanwa");
      await expect(page.getByTestId("canvas-view")).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect((await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);

      await page.getByRole("button", { name: "Nowa kanwa" }).click();
      await page.getByRole("button", { name: "Tekst", exact: true }).click();
      await page.getByLabel("Tekst karty").fill("Próba ciśnieniowa");
      await page.getByTestId("canvas-board").click({ position: { x: 6, y: 6 } });
      await page.getByRole("button", { name: "Notatka", exact: true }).click();
      const dialog = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
      expect(dialog.violations.map((v) => v.id)).toEqual([]);
      await page.getByRole("button", { name: /Rury PEX/ }).click();
      await page.getByRole("group", { name: "Notatka Rury PEX" }).click({ position: { x: 10, y: 60 } });
      await expect(page.getByRole("button", { name: "Kolor zielony" })).toBeVisible();
      const board = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      for (const v of board.violations) console.log(`[a11y] kanwa ${size} ${theme} | ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(board.violations.map((v) => v.id)).toEqual([]);
    });
  }
}
