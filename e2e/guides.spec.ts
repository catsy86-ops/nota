import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// Samouczek (2026-10-30, od 4.1 pytanie i „Gotowe”): wybór działów i branży; przewodnik Pracy
// przy pierwszym wejściu i z „?”; podpowiedź Grafiku raz. `kaczy.guides.force` — podpowiedzi także pod webdriverem.

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

/** Na iPhonie w Safari przed pytaniem stoi karta „Najpierw dodaj do ekranu” (4.2). */
async function passInstallCard(page: Page): Promise<boolean> {
  const ios = await page.evaluate(() => /iPhone/.test(navigator.userAgent));
  if (ios) await page.getByTestId("onboarding-tour").getByRole("button", { name: "Dalej" }).click();
  return ios;
}

test("4.1: samouczek pyta, do czego są NOTKI; wybór ustawia działy, pasek i branżę, a zamknięcie jest zapamiętane @mobile", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByTestId("onboarding-tour");
  const ios = await passInstallCard(page);
  await expect(tour.getByRole("heading", { name: "Do czego użyjesz NOTEK?" })).toBeVisible();
  await expect(tour.getByRole("group", { name: "Karty przewodnika" }).getByRole("button")).toHaveCount(ios ? 3 : 2);
  await expect(tour.getByRole("radio", { name: /^Wszystko/ })).toBeChecked();
  await tour.getByRole("radio", { name: /^Praca na budowie/ }).click();
  await tour.getByRole("radio", { name: "Elektryk" }).click();
  await expect(tour.getByRole("radio", { name: "Elektryk" })).toBeChecked();
  await expect(tour.getByRole("button", { name: "Dalej" })).toBeInViewport({ ratio: 0.99 });
  const axe = await new AxeBuilder({ page }).include("[data-testid='onboarding-tour']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await tour.getByRole("button", { name: "Dalej" }).click();
  await expect(tour.getByRole("heading", { name: "Gotowe, dodaj budowę" })).toBeVisible();
  await expect(tour.getByText("Otworzymy Pracę")).toBeVisible();
  // Cała karta mieści się na ekranie telefonu (390×844) — przycisk bez przewijania.
  await expect(tour.getByRole("button", { name: "Otwórz Pracę" })).toBeInViewport({ ratio: 0.99 }); // WebKit liczy subpiksele (0,9999)
  await expect(tour.getByTestId("tour-where")).toContainText("Praca");
  await tour.getByRole("button", { name: "Otwórz Pracę" }).click();
  await expect(tour).toBeHidden();
  await expect(page.getByTestId("site-home-new")).toBeVisible();

  const nav = page.locator("[data-shell-nav]");
  await expect(nav.getByRole("button", { name: "Praca" })).toBeVisible();
  await nav.getByRole("button", { name: "Więcej" }).click();
  await expect(page.getByRole("button", { name: "Kalendarz" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Długi" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await nav.getByRole("button", { name: "Praca" }).click();
  await expect(page.getByTestId("study-view")).toBeVisible();
  // Jedna branża: przełącznika obok tytułu nie ma, więc wybór sprawdzamy w ustawieniu.
  expect(await page.evaluate(() => Object.values(localStorage).some((v) => v.includes('"on":["elektryk"]')))).toBe(true);

  await page.reload();
  await page.waitForTimeout(1000); // czas: sprawdzamy brak — dłużej niż opóźnienie pokazania przewodnika
  await expect(page.getByTestId("onboarding-tour")).toHaveCount(0);
});

test.describe("iPhone w Safari (4.2)", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  test("pierwsza karta każe najpierw dodać aplikację do ekranu @mobile", async ({ page }) => {
    await page.goto("/");
    const tour = page.getByTestId("onboarding-tour");
    await expect(tour.getByRole("heading", { name: "Najpierw dodaj do ekranu" })).toBeVisible();
    await expect(tour.getByText("Do ekranu początkowego")).toBeVisible();
    await expect(tour.getByRole("button", { name: "Dalej" })).toBeInViewport({ ratio: 0.99 });
    await tour.getByRole("button", { name: "Dalej" }).click();
    await expect(tour.getByRole("heading", { name: "Do czego użyjesz NOTEK?" })).toBeVisible();
  });
});

test("U3.4: karta „Gotowe” w samouczku — „Połącz urządzenie” otwiera Ustawienia na Sync i zamyka samouczek @mobile", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByTestId("onboarding-tour");
  await passInstallCard(page);
  await expect(tour.getByRole("heading", { name: "Do czego użyjesz NOTEK?" })).toBeVisible();
  await tour.getByRole("button", { name: /: Gotowe, pisz$/ }).click();
  await expect(tour.getByRole("heading", { name: "Gotowe, pisz" })).toBeVisible();
  await expect(tour.getByRole("button", { name: "Zrób kopię" })).toBeVisible();
  await tour.getByRole("button", { name: "Połącz urządzenie" }).click();
  await expect(tour).toBeHidden();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Mam już grupę" })).toBeVisible();
});

test("4.7: przewodnik Pracy czeka, aż będzie budowa @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.guides.force", "1");
  });
  await page.goto("/praca");
  await expect(page.getByTestId("study-view")).toBeVisible();
  await page.waitForTimeout(1200); // czas: sprawdzamy brak — dłużej niż opóźnienie pokazania przewodnika
  await expect(page.getByTestId("work-guide")).toHaveCount(0);
});

test("przewodnik Pracy nie wyskakuje komuś, kto ma już wpis @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [
      { id: "a", at: Date.now() - 3_600_000, kind: "ok", topic: null, text: "Pion", site: "Lipowa 5", checked: [], images: [] }] }));
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.guides.force", "1");
  });
  await page.goto("/praca");
  await expect(page.getByTestId("study-view")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200); // czas: sprawdzamy brak — dłużej niż opóźnienie pokazania przewodnika
  await expect(page.getByTestId("work-guide")).toHaveCount(0);
});

test("przewodnik Pracy: sam przy wejściu z budową bez wpisu, raz; potem z „?” @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "site");
    localStorage.setItem("kaczy.guides.force", "1");
  });
  await page.goto("/praca");
  await page.getByTestId("site-home-new").click();
  await page.getByLabel("Nazwa budowy").fill("Lipowa 5");
  await page.getByRole("button", { name: "Utwórz budowę" }).click();
  await expect(page.getByTestId("site-home-empty")).toHaveCount(0);
  await page.waitForTimeout(500); // czas: zapis budowy do IndexedDB przed odświeżeniem
  await page.reload();
  const guide = page.getByTestId("work-guide");
  await expect(guide.getByRole("heading", { name: "Wpis z budowy" })).toBeVisible();
  for (let i = 0; i < 4; i++) await guide.getByRole("button", { name: "Dalej" }).click();
  await expect(guide.getByRole("heading", { name: "Rozliczenie i raport" })).toBeVisible();
  await guide.getByRole("button", { name: "Do roboty" }).click();
  await expect(guide).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("study-view")).toBeVisible();
  await page.waitForTimeout(900); // czas: sprawdzamy brak — dłużej niż opóźnienie pokazania przewodnika
  await expect(page.getByTestId("work-guide")).toHaveCount(0);
  // Telefon: narzędzia Pracy (z przewodnikiem) rozwijają się spod klucza obok tytułu (Faza 3 planu wyglądu).
  await page.getByRole("button", { name: "Narzędzia Pracy" }).click();
  await page.getByRole("button", { name: "Przewodnik po Pracy" }).click();
  await expect(page.getByTestId("work-guide").getByRole("heading", { name: "Wpis z budowy" })).toBeVisible();
});

test("podpowiedź Grafiku: raz, zamknięta nie wraca @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.guides.force", "1");
  });
  await page.goto("/grafik");
  const hint = page.getByTestId("shifts-hint");
  await expect(hint).toContainText("Pierwszy raz w Grafiku?");
  // Podpowiedź nie spycha „Cyklu” pod dolny pasek (2.5).
  const [cycle, nav] = [await page.getByRole("button", { name: "Cykl", exact: true }).boundingBox(), await page.locator("[data-shell-nav]").boundingBox()];
  if (nav) expect(cycle!.y + cycle!.height).toBeLessThanOrEqual(nav.y);
  await hint.getByRole("button", { name: "Zamknij podpowiedź" }).click();
  await expect(hint).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Grafik:/ })).toBeVisible();
  await expect(page.getByTestId("shifts-hint")).toHaveCount(0);
});

test("U15: podpowiedź Dziś przy pierwszym wejściu, zamknięta nie wraca @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.guides.force", "1");
  });
  await page.goto("/dzis");
  const hint = page.getByTestId("today-hint");
  await expect(hint).toContainText("Pierwszy raz w Dziś?");
  await hint.getByRole("button", { name: "Zamknij podpowiedź" }).click();
  await expect(hint).toBeHidden();
  await page.reload();
  await expect(page.getByTestId("today-shift-card").or(page.locator("main").first())).toBeVisible();
  await page.waitForTimeout(500); // czas: sprawdzamy brak — leniwa podpowiedź miałaby czas się wczytać
  await expect(page.getByTestId("today-hint")).toHaveCount(0);
});

// P0.6 (plan Budowa i Dziennik): trzy podpowiedzi Pracy przy pierwszym użyciu, każda raz.
test("podpowiedzi Pracy: koniec dnia, przytrzymanie wpisu, segmenty karty @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.guides.force", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.guides.seen.v1", JSON.stringify({ work: 1 }));
    localStorage.setItem("kaczy.study.tab.v1", "site");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 60_000, kind: "ok", topic: null, text: "Podejścia w łazience", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.goto("/praca");
  const endDay = page.getByTestId("end-day-hint");
  await expect(endDay).toContainText("Zakończ dzień");
  await endDay.getByRole("button", { name: "Zakończ dzień" }).click();
  await expect(page.getByText(/Zakończ dzień · krok 1/)).toBeVisible();
  await page.keyboard.press("Escape");

  const hold = page.getByTestId("journal-hold-hint");
  await expect(hold).toContainText("Przytrzymaj wpis");
  await hold.getByRole("button", { name: "Zamknij podpowiedź" }).click();
  await expect(hold).toBeHidden();

  await page.getByTestId("study-journal").getByRole("button", { name: /Lipowa 5: karta budowy/ }).click();
  await expect(page.getByTestId("card-segments-hint")).toContainText("Karta ma pięć części.");

  await page.reload();
  await expect(page.getByTestId("end-day-hint")).toHaveCount(0);
});

test("karta budowy otwarta z „Budowa” po zamknięciu wraca na „Budowa” @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "site");
  });
  await page.goto("/praca");
  await page.getByTestId("site-home-new").click();
  await page.getByLabel("Nazwa budowy").fill("Lipowa 5");
  await page.getByRole("button", { name: "Utwórz budowę" }).click();
  await page.getByRole("button", { name: /^Karta budowy:/ }).click();
  await expect(page.getByRole("dialog", { name: /Lipowa 5/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Budowa" })).toHaveAttribute("aria-selected", "true");
});
