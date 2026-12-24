import { test, expect } from "@playwright/test";
import { seedNotes } from "./helpers";

// 2.6: Terminy zaczynają od listy, na szerokim ekranie ze szczegółami obok; wybór „Kafle” zostaje po odświeżeniu (per urządzenie).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("Terminy: na start lista, a „Kafle” zapamiętują się po odświeżeniu", async ({ page }) => {
  await page.goto("/przypomnienia");
  const option = (name: string) => page.getByRole("radiogroup", { name: "Układ Terminów" }).getByRole("radio", { name });
  await expect(option("Lista")).toHaveAttribute("aria-checked", "true");
  await option("Kafle").click();
  await expect(option("Kafle")).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(option("Kafle")).toHaveAttribute("aria-checked", "true");
  await option("Lista").click();
  await expect(option("Lista")).toHaveAttribute("aria-checked", "true");
});

test.describe("szczegóły obok listy", () => {
  const at = (d: number, h: number) => new Date(2026, 9, d, h).getTime();
  const base = { color: "default", pinned: false, archived: false, labels: [] as string[], createdAt: 1, updatedAt: 1 };
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 9, 5, 12, 0));
    await seedNotes(page, [
      { ...base, id: "a", title: "Rachunek", content: "Konto w szufladzie", reminder: at(6, 9) },
      { ...base, id: "b", title: "Dentysta", content: "Zabrać zdjęcie", reminder: at(8, 10), labels: ["zdrowie"] },
      { ...base, id: "c", title: "Przegląd auta", content: "", reminder: at(20, 8) },
    ]);
  });

  test("klik pokazuje termin obok, „Gotowe” przechodzi dalej, a Enter przechodzi do notatki", async ({ page }) => {
    await page.goto("/przypomnienia");
    const panel = page.getByRole("complementary", { name: "Szczegóły terminu" });
    const list = page.locator("[data-reminders-list]");
    await expect(panel.getByRole("article", { name: "Rachunek" })).toContainText("Konto w szufladzie");

    await list.getByRole("button", { name: /^Dentysta/ }).click();
    await expect(panel.getByRole("article", { name: "Dentysta" })).toContainText("czwartek, 8 października");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Fokus po „Gotowe” idzie na sąsiedni termin w grupie, więc panel pokazuje właśnie jego.
    await list.getByRole("listitem").filter({ hasText: "Dentysta" }).getByRole("button", { name: "Gotowe" }).click();
    await expect(list.getByRole("button", { name: /^Dentysta/ })).toHaveCount(0);
    await expect(panel.getByRole("article", { name: "Rachunek" })).toBeVisible();

    await list.getByRole("button", { name: /^Przegląd auta/ }).press("Enter");
    await expect(page.getByRole("heading", { name: "Notatki", level: 1 })).toBeVisible();
    await expect(page.locator('[data-note-id="c"]')).toBeInViewport();
  });

  test("„Zmień termin” w szczegółach zapisuje nową godzinę", async ({ page }) => {
    await page.goto("/przypomnienia");
    const panel = page.getByRole("complementary", { name: "Szczegóły terminu" });
    await panel.getByRole("button", { name: "Zmień termin" }).click();
    await page.locator('input[type="time"]').fill("18:45");
    await page.getByRole("button", { name: "Zapisz", exact: true }).click();
    await expect(panel).toContainText("18:45");
    await expect(page.locator("[data-reminders-list]")).toContainText("18:45");
  });

  test("poniżej 1280 px nie ma panelu, a klik przechodzi do notatki", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto("/przypomnienia");
    const row = page.locator("[data-reminders-list]").getByRole("button", { name: /^Rachunek/ });
    await expect(row).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Szczegóły terminu" })).toHaveCount(0);
    await row.click();
    await expect(page.getByRole("heading", { name: "Notatki", level: 1 })).toBeVisible();
    await expect(page.locator('[data-note-id="a"]')).toBeInViewport();
  });
});
