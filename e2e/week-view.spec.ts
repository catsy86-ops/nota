import { expect, test } from "@playwright/test";
import { seedNotes } from "./helpers";
import { SHIFT_TEST_TYPES } from "./helpers/shiftSeed";

// Paczka 4 planu rozwoju działów: „Ten tydzień”. Środa 14.10.2026, 12:00, trwa zmiana 06–14.
const T = new Date("2026-10-14T12:00:00").getTime();
const DAY = 86_400_000;
const note = (id: string, title: string, extra: object = {}) => ({ id, title, content: "", color: "default", pinned: false, archived: false, labels: [], createdAt: T, updatedAt: T, ...extra });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(T);
  await seedNotes(page, [note("a", "Dentysta", { reminder: T + DAY }), note("b", "Zakupy"), note("c", "Odbiór", { reminder: T + 7 * DAY })]);
  await page.addInitScript(([types, t]) => {
    if (sessionStorage.getItem("week-seeded")) return;
    sessionStorage.setItem("week-seeded", "1");
    const d = { type: "d" };
    localStorage.setItem("kaczy:shifts", JSON.stringify({ version: 2, types, patterns: [], days: { "2026-10-12": d, "2026-10-13": { type: "d", note: "Lipowa 5" }, "2026-10-14": d, "2026-10-15": d } }));
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [
      { id: "j", at: t - 86_400_000, kind: "ok", topic: null, text: "Pion", site: "Lipowa 5", checked: [], images: [] },
    ] }));
  }, [SHIFT_TEST_TYPES, T] as const);
});

test("z paska godzin na Dziś do planu tygodnia: zmiany, terminy, budowy i sumy", async ({ page }) => {
  await page.goto("/dzis");
  await page.getByTestId("today-week").click();
  await expect(page).toHaveURL(/\/tydzien$/);
  const day = (key: string) => page.locator(`[data-testid="week-day"][data-day="${key}"]`);
  await expect(page.getByTestId("week-day")).toHaveCount(7);
  await expect(page.getByTestId("week-totals")).toHaveText(/Przepracowane: 16 h.*Zaplanowane: 16 h/);
  await expect(day("2026-10-14")).toHaveAttribute("aria-current", "date");
  await expect(day("2026-10-13")).toContainText("Lipowa 5, 8 h");
  await expect(day("2026-10-15")).toContainText("Dentysta");
  await expect(page.getByRole("heading", { name: "Notatki z ostatnich 7 dni" })).toBeVisible();

  await page.getByRole("button", { name: "Następny tydzień" }).click();
  await expect(day("2026-10-21")).toContainText("Odbiór");
  await page.getByTestId("week-view").getByRole("button", { name: "Ten tydzień", exact: true }).click();
  await day("2026-10-15").getByRole("button", { name: /otwórz w Kalendarzu/ }).click();
  await expect(page).toHaveURL(/\/kalendarz/);
});

test("szukanie chowa plan i zostawia wyniki", async ({ page }) => {
  await page.goto("/tydzien");
  await expect(page.getByTestId("week-view")).toBeVisible();
  await page.getByPlaceholder(/zukaj/i).first().fill("Zakupy");
  await expect(page.getByTestId("week-view")).toHaveCount(0);
  await expect(page.locator("[data-note-id]").filter({ hasText: "Zakupy" })).toBeVisible();
});
