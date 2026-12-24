import { test, expect } from "@playwright/test";

// Samouczek (2026-10-30, U15: trzy karty): wybór działów i stylu, Wstecz/Dalej, strzałki; przewodnik Pracy
// przy pierwszym wejściu i z „?”; podpowiedź Grafiku raz. `kaczy.guides.force` — podpowiedzi także pod webdriverem.

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test("U15: samouczek na start w trzech kartach — działy, styl, gotowe; zamknięcie zapamiętane @mobile", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByTestId("onboarding-tour");
  await expect(tour.getByRole("heading", { name: "Witaj w notkach" })).toBeVisible();
  await expect(tour.getByRole("group", { name: "Karty przewodnika" }).getByRole("button")).toHaveCount(3);
  await tour.getByRole("button", { name: "Grafik", exact: true }).click();
  await expect(tour.getByRole("button", { name: "Grafik", exact: true })).toHaveAttribute("aria-pressed", "false");

  await tour.getByRole("button", { name: "Dalej" }).click();
  await expect(tour.getByRole("heading", { name: "Wybierz wygląd" })).toBeVisible();
  const skins = tour.getByRole("radiogroup", { name: "Styl aplikacji" });
  await expect(skins.getByRole("radio", { name: "Zeszyt" })).toHaveAttribute("aria-checked", "true");
  await skins.getByRole("radio", { name: "Kafle" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "kafle");
  await expect(skins.getByRole("radio", { name: "Kafle" })).toHaveAttribute("aria-checked", "true");

  await tour.getByRole("button", { name: "Wstecz" }).click();
  await expect(tour.getByRole("heading", { name: "Witaj w notkach" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(tour.getByRole("heading", { name: "Gotowe, pisz" })).toBeVisible();
  await expect(tour.getByText("Stuknij duży + na dole")).toBeVisible();
  // Cała karta mieści się na ekranie telefonu (390×844) — „Zaczynamy” bez przewijania.
  await expect(tour.getByRole("button", { name: "Zaczynamy" })).toBeInViewport({ ratio: 0.99 }); // WebKit liczy subpiksele (0,9999)
  // Odznaczony Grafik nie trafia na listę „Gdzie co jest”.
  const where = tour.getByTestId("tour-where");
  await expect(where).toContainText("Dziś i Terminy");
  await expect(where).toContainText("Praca");
  await expect(where).not.toContainText("Grafik");
  await tour.getByRole("button", { name: "Zaczynamy" }).click();
  await expect(tour).toBeHidden();

  await page.reload();
  await page.waitForTimeout(1000); // czas: sprawdzamy brak — dłużej niż opóźnienie pokazania przewodnika
  await expect(page.getByTestId("onboarding-tour")).toHaveCount(0);
});

test("U3.4: karta „Gotowe” w samouczku — „Połącz urządzenie” otwiera Ustawienia na Sync i zamyka samouczek @mobile", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByTestId("onboarding-tour");
  await expect(tour.getByRole("heading", { name: "Witaj w notkach" })).toBeVisible();
  await tour.getByRole("button", { name: /^Karta 3:/ }).click();
  await expect(tour.getByRole("heading", { name: "Gotowe, pisz" })).toBeVisible();
  await expect(tour.getByRole("button", { name: "Zrób kopię" })).toBeVisible();
  await tour.getByRole("button", { name: "Połącz urządzenie" }).click();
  await expect(tour).toBeHidden();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Mam już grupę" })).toBeVisible();
});

test("przewodnik Pracy: sam przy pierwszym wejściu, raz; potem z „?” @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.guides.force", "1");
  });
  await page.goto("/praca");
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
