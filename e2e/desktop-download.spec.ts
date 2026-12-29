import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

// „Pobierz na komputer”: widoczne od razu w pasku bocznym w przeglądarce na Windows, poza nią wcale.
const URL_EXE = "https://github.com/catsy86-ops/nota/releases/latest/download/notki-komputer.exe";
const ua = (system: string) => `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36`;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test.describe("Windows", () => {
  test.use({ viewport: { width: 1440, height: 900 }, userAgent: ua("Windows NT 10.0; Win64; x64") });

  test("przycisk bez rozwijania „Narzędzi”, kroki i link, bez naruszeń axe", async ({ page }) => {
    await page.goto("/");
    const button = page.getByRole("button", { name: "Pobierz na komputer" });
    await expect(button).toBeInViewport();
    await button.click();
    const dialog = page.getByRole("dialog", { name: "NOTKI na komputer" });
    await expect(dialog.getByRole("link", { name: "Pobierz" })).toHaveAttribute("href", URL_EXE);
    await expect(dialog.getByText("Uruchom mimo to")).toBeVisible();
    await page.waitForTimeout(400); // czas: wjazd okna — axe w trakcie liczy kontrast z półprzezroczystości
    const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
    // Esc zamyka tylko okno: dawniej chował też pasek boczny.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(button).toHaveCount(0);
  });
});

test.describe("Mac", () => {
  test.use({ viewport: { width: 1440, height: 900 }, userAgent: ua("Macintosh; Intel Mac OS X 10_15_7") });

  test("bez przycisku", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Ustawienia" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Pobierz na komputer" })).toHaveCount(0);
  });
});
