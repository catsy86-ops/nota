import { test, expect, type Page } from "@playwright/test";

// Rozmiar tekstu (src/lib/textSize.ts): przyciski w Ustawieniach, zapis, skala korzenia
// i brak poziomego przewijania przy największym kroku na telefonie.

const VIEWS = ["/", "/przypomnienia", "/kalendarz", "/grafik", "/praca"];

async function withStep(page: Page, step: number) {
  await page.addInitScript((s) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.textSize.v1", String(s));
  }, step);
}

test("Ustawienia → Wygląd: „Zwiększ” i „Zmniejsz” zmieniają krok, „Przywróć” wraca do domyślnego", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia", exact: true }).first().click();

  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-text-size", "1");
  await page.getByRole("button", { name: "Zwiększ tekst" }).click();
  await expect(root).toHaveAttribute("data-text-size", "2");
  await page.getByRole("button", { name: "Zmniejsz tekst" }).click();
  await page.getByRole("button", { name: "Zmniejsz tekst" }).click();
  await expect(root).toHaveAttribute("data-text-size", "0");
  await expect(page.getByRole("button", { name: "Zmniejsz tekst" })).toBeDisabled();
  await page.getByRole("button", { name: "Przywróć", exact: true }).click();
  await expect(root).toHaveAttribute("data-text-size", "1");
});

test("największy rozmiar: skala korzenia 140 % i bez poziomego przewijania na telefonie", async ({ page }) => {
  await withStep(page, 4);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of VIEWS) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const size = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    expect(parseFloat(size), `korzeń na ${path}`).toBeCloseTo(16 * 1.4, 1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `poziome przewijanie na ${path}`).toBeLessThanOrEqual(1);
  }
});

// Akcje działu stoją obok tytułu, dopóki się mieszczą, a potem schodzą pod niego. Dawniej wchodziły na tytuł.
test("główka: akcje działu nie zasłaniają tytułu przy dużym tekście i na wąskim oknie", async ({ page }) => {
  await withStep(page, 4);
  for (const [path, width] of [["/praca", 390], ["/grafik", 320], ["/kalendarz", 768], ["/praca", 1024]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path);
    await expect(page.locator("[data-page-head] h1")).toBeVisible();
    await expect(page.locator("[data-page-actions] button:visible").first()).toBeVisible();
    const covered = await page.evaluate(() => {
      const title = document.querySelector("[data-page-head] h1")!.getBoundingClientRect();
      return [...document.querySelectorAll("[data-page-actions] button")]
        .map((b) => ({ name: b.getAttribute("aria-label") ?? b.textContent, r: b.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.left < title.right && r.right > title.left && r.top < title.bottom && r.bottom > title.top)
        .map((x) => x.name);
    });
    expect(covered, `akcje na tytule: ${path} przy ${width} px`).toEqual([]);
  }
});

test("mniejszy rozmiar zmniejsza korzeń do 90 %", async ({ page }) => {
  await withStep(page, 0);
  await page.goto("/");
  const size = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  expect(parseFloat(size)).toBeCloseTo(16 * 0.9, 1);
});

// DW-6 (plan wyglądu 2026-12-13): ekran dotykowy bez zapisu startuje od 112,5 %; ręczny wybór zostaje.
test.describe("ekran dotykowy", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("bez zapisu domyślny jest „Większy” (112,5 %) i nic nie trafia do zapisu", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
    await page.goto("/");
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-text-size", "2");
    expect(parseFloat(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize))).toBeCloseTo(16 * 1.125, 1);
    expect(await page.evaluate(() => localStorage.getItem("kaczy.textSize.v1"))).toBeNull();
  });

  test("ręcznie zapisane 100 % zostaje na telefonie", async ({ page }) => {
    await withStep(page, 1);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-text-size", "1");
  });
});
