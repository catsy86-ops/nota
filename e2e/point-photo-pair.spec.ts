import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { inCard } from "./helpers";

// P2.5 Pary „przed i po”: zdjęcie punktu przed zakryciem i po białym montażu obok siebie w wierszu punktu;
// P4.2 historia punktu i pomieszczenia.
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const png = { name: "punkt.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") };

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 1, 9, 0).getTime());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: new Date(2026, 10, 30, 9).getTime(), kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("punkt: zdjęcie przed zakryciem, biały montaż, zdjęcie po — para w wierszu punktu", async ({ page }) => {
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();
  const card = page.getByTestId("site-card");
  const points = await inCard(card, "site-points");
  await points.getByRole("button", { name: /^\+ Łazienka/ }).click();
  const row = points.getByTestId("site-point").filter({ hasText: "Umywalka" });

  await row.getByRole("button", { name: "Zdjęcie punktu: Umywalka" }).click();
  await points.getByTestId("point-photo-input").setInputFiles(png);
  await expect(row.getByRole("img", { name: "Ostatnie zdjęcie: Umywalka" })).toBeVisible();
  await expect(row.getByTestId("point-photo-pair")).toHaveCount(0);

  await page.clock.setFixedTime(new Date(2026, 11, 2, 9, 0).getTime());
  await row.getByRole("checkbox", { name: "Umywalka: biały montaż" }).click();
  await page.clock.setFixedTime(new Date(2026, 11, 2, 15, 0).getTime());
  await row.getByRole("button", { name: "Zdjęcie punktu: Umywalka" }).click();
  await points.getByTestId("point-photo-input").setInputFiles(png);

  const pair = row.getByTestId("point-photo-pair");
  await expect(pair.getByRole("img", { name: "Przed zakryciem: Umywalka" })).toBeVisible();
  await expect(pair.getByRole("img", { name: "Po montażu: Umywalka" })).toBeVisible();

  // P4.2: „Wszystko o tym punkcie” — kroki i wpisy od najstarszego.
  await row.getByRole("button", { name: "Wszystko o punkcie: Umywalka" }).click();
  const history = page.getByTestId("point-history");
  await expect(history.getByRole("heading")).toHaveText("Łazienka — Umywalka");
  await expect(history.locator("[data-history-kind]")).toHaveCount(5); // 2 zdjęcia + podejście, próba, montaż
  await expect(history.locator("[data-history-kind=step]").last()).toContainText("Odhaczono: biały montaż");
  const histAxe = await new AxeBuilder({ page }).include("[data-testid=point-history]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(histAxe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);
  await points.getByRole("button", { name: "Opcje pomieszczenia: Łazienka" }).click();
  await page.getByRole("menuitem", { name: "Historia pomieszczenia" }).click();
  await expect(page.getByTestId("point-history").getByRole("heading")).toHaveText("Historia: Łazienka");
  await page.keyboard.press("Escape");

  const axe = await new AxeBuilder({ page }).include("[data-testid=site-points]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
