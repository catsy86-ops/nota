import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedNotes, undoIn } from "./helpers";

// Etap 3 planu: treść zakładki wjeżdża z właściwej strony (3.4), a „Cofnij” oddaje rzecz na miejsce i ją podświetla (3.8).

/** Zapisuje przesunięcia uruchomione z kodu (`playEnter`), bo sam ruch trwa 220 ms i test mógłby go przegapić. */
async function recordSlides(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __slides: string[] };
    w.__slides = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const first = Array.isArray(frames) ? (frames[0] as Keyframe | undefined) : undefined;
      if (this.parentElement?.getAttribute("role") === "tabpanel" && String(first?.transform).startsWith("translateX")) w.__slides.push(String(first?.transform));
      return animate.call(this, frames, options);
    };
  });
}
/** Strony, z których wjechała treść od ostatniego odczytu. */
const slides = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __slides: string[] };
  return [...new Set(w.__slides.splice(0))];
});

const note = (id: string, title: string, extra: object = {}) => ({
  id, title, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], reminder: null,
  priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...extra,
});

/** Podświetlenie gaśnie samo, a znacznik znika z wiersza. */
async function expectLit(row: Locator) {
  await expect(row).toHaveAttribute("data-lit", "");
  await expect(row).not.toHaveAttribute("data-lit", "");
}

test("Praca: następna zakładka wjeżdża z prawej, powrót z lewej, a wejście w dział bez ruchu", async ({ page }) => {
  await recordSlides(page);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "site");
  });
  await page.goto("/praca");
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await expect(tab("Budowa")).toHaveAttribute("data-state", "active");
  await expect(page.getByRole("tabpanel", { name: "Budowa" })).toBeVisible();
  expect(await slides(page)).toEqual([]);
  // Pierwsze 400 ms po pokazaniu widoku liczy się jeszcze jako jego wyświetlenie (`SETTLE_MS`).
  const since = await page.evaluate(() => performance.now());
  await expect.poll(() => page.evaluate((t) => performance.now() - t, since)).toBeGreaterThan(400);

  await tab("Dziennik").click();
  await expect(tab("Dziennik")).toHaveAttribute("data-state", "active");
  expect(await slides(page)).toEqual(["translateX(12px)"]);
  await tab("Klienci").click();
  await expect(tab("Klienci")).toHaveAttribute("data-state", "active");
  expect(await slides(page)).toEqual(["translateX(12px)"]);
  await tab("Budowa").click();
  await expect(tab("Budowa")).toHaveAttribute("data-state", "active");
  expect(await slides(page)).toEqual(["translateX(-12px)"]);
});

test("Notatki: „Cofnij” po koszu oddaje przypiętą notatkę do Przypiętych i ją podświetla", async ({ page }) => {
  await seedNotes(page, [note("p", "Przypięta", { pinned: true }), note("z", "Zwykła")]);
  await page.goto("/");
  const tile = page.locator('[data-note-id-wrap="p"]');
  await expect(tile).toBeVisible();
  await page.keyboard.press("Home");
  await page.keyboard.press("Delete");
  await expect(tile).toHaveCount(0);
  await undoIn(page, "Przeniesiono do kosza").click();
  await expectLit(tile);
  await expect(tile.locator("[data-note-id]")).toHaveAttribute("data-pinned", "true");
});

test("Dziś: „Cofnij” po „Gotowe” oddaje termin na listę i go podświetla", async ({ page }) => {
  // Termin dopiero po południu: zaległy pokazałby własny dymek nad tym z „Cofnij”.
  await page.clock.setFixedTime(new Date(2026, 10, 6, 12, 0).getTime());
  await seedNotes(page, [note("t", "Odbiór kotła", { reminder: new Date(2026, 10, 6, 15, 0).getTime() })]);
  await page.goto("/dzis");
  const row = page.getByTestId("today-due").locator('[data-row-id="t"]');
  await row.getByRole("button", { name: "Gotowe" }).click();
  await expect(row).toHaveCount(0);
  await undoIn(page, "Przypomnienie odhaczone").click();
  await expectLit(row);
});

test("Długi: „Cofnij” po usunięciu wpisu oddaje go do historii osoby i podświetla", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/dlugi");
  await page.getByRole("button", { name: "Dodaj pierwszy wpis" }).click();
  const form = page.getByRole("form", { name: "Nowy wpis" });
  await form.getByRole("radio", { name: "Pożyczka dla", exact: true }).click();
  await form.getByLabel("Kto").fill("Marek");
  await form.getByLabel("Kwota", { exact: true }).fill("20");
  await form.getByRole("button", { name: "Zapisz wpis" }).click();
  await page.getByRole("list", { name: "Osoby i salda" }).getByRole("button", { name: /Marek/ }).click();
  const row = page.getByRole("group", { name: "Historia" }).locator("[data-row-id]");
  await row.getByRole("button", { name: /^Usuń wpis/ }).click();
  await expect(row).toHaveCount(0);
  await undoIn(page, "Usunięto wpis").click();
  await expectLit(row);
});
