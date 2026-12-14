import { test, expect, type Page } from "@playwright/test";

// Plan wyglądu i UX 2026-12-13, Faza 5: ruch „długopis”. Przy ograniczonym ruchu stan końcowy jest od razu; podpis dnia
// pisze się tylko przy pierwszym wejściu danego dnia (R7).

const T = new Date("2026-10-14T12:00:00").getTime();

async function prepare(page: Page) {
  await page.clock.setFixedTime(T);
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
}

/** Animacje czasowe na elemencie (bez osi przewijania `scroll-fade-x`). */
const timedAnimations = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) =>
    el.getAnimations({ subtree: true }).filter((a) => a.timeline instanceof DocumentTimeline && a.playState !== "finished").length);

test("R7: podpis dnia pisze się przy pierwszym wejściu, a przy drugim tego samego dnia stoi gotowy", async ({ page }) => {
  await prepare(page);
  await page.goto("/dzis");
  const sig = page.locator(".day-sig-pen");
  await expect(sig).toHaveAttribute("data-write", "");
  await page.reload();
  await expect(sig).toBeVisible();
  await expect(sig).not.toHaveAttribute("data-write", "");
});

test.describe("ograniczony ruch", () => {
  test.use({ reducedMotion: "reduce" });

  test("podpis dnia i wynik rundy od razu w stanie końcowym", async ({ page }) => {
    await prepare(page);
    await page.goto("/dzis");
    await expect(page.locator(".day-sig-pen")).toBeVisible();
    expect(await timedAnimations(page, ".day-sig-pen")).toBe(0);

    await page.goto("/praca");
    await page.getByRole("tab", { name: "Quiz" }).click().catch(() => undefined);
    await page.getByRole("button", { name: "Zacznij rundę" }).click();
    for (let i = 1; i <= 10; i++) {
      await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
      await page.getByRole("button", { name: i < 10 ? "Dalej" : "Zobacz wynik" }).click();
    }
    const result = page.getByRole("region", { name: "Wynik rundy" });
    await expect(result).toBeVisible();
    // Liczba w DOM jest końcowa, a licznik i zakreślenie nie grają.
    expect(await timedAnimations(page, '[aria-label="Wynik rundy"] .count-up')).toBe(0);
    expect(await timedAnimations(page, '[aria-label="Wynik rundy"] .pen-draw')).toBe(0);
  });
});
