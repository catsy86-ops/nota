import { test, expect, type Locator, type Page } from "@playwright/test";

// Puste stany (QoL): pusty wynik wyszukiwania ma „Wyczyść wyszukiwanie”; pusty widok ma „Nowa notatka”.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("pusty wynik wyszukiwania: „Wyczyść wyszukiwanie” przywraca listę", async ({ page }) => {
  await page.goto("/");
  const search = page.getByPlaceholder(/zukaj/i).first();
  await search.fill("qwertyxyz");
  await expect(page.getByText(/Brak wyników/).first()).toBeVisible();
  await page.getByTestId("empty-clear-search").click();
  await expect(search).toHaveValue("");
});

test("puste Archiwum i Kosz: opis bez przycisku „Nowa notatka” (U1.7)", async ({ page }) => {
  for (const [path, title] of [["/archiwum", "Archiwum jest puste"], ["/kosz", "Kosz jest pusty"]]) {
    await page.goto(path);
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.locator("main").getByRole("button", { name: "Nowa notatka" })).toHaveCount(0);
  }
});

test("pusta lista Notatek: przycisk „Napisz pierwszą notatkę” otwiera kompozytor (N-3)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Zacznij tworzyć").first()).toBeVisible();
  await page.getByRole("button", { name: "Napisz pierwszą notatkę" }).first().click();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
});

test.describe("telefon 390×664: pusty ekran mieści się nad dolnym paskiem (2.5)", () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  /** Odstęp dołu elementu od dolnego paska; `null`, dopóki pasek nie dojechał na swoje miejsce. */
  async function aboveNav(page: Page, button: Locator): Promise<number | null> {
    const [box, bar] = [await button.boundingBox(), await page.locator("[data-shell-nav]").boundingBox()];
    return box && bar && Math.round(bar.y + bar.height) <= 664 ? Math.round(bar.y - box.y - box.height) : null;
  }

  // „Ten tydzień” ma zawsze plan siedmiu dni, bez pustego stanu. Dziś i Grafik mają osobne testy niżej: tam główny przycisk stoi w karcie dnia i w palecie, nad pustym stanem.
  for (const route of ["/", "/archiwum", "/kosz", "/przypomnienia", "/skrzynka", "/etykieta/pusta", "/dlugi", "/praca", "/cwiczenia"]) {
    test(route, async ({ page }) => {
      await page.goto(route);
      const empty = page.locator("main [data-status]:visible").last();
      await expect(empty).toBeVisible();
      const nav = page.locator("[data-shell-nav]");
      // Ostatni widoczny element pustego stanu (przycisk albo opis); poll, bo stan i pasek wjeżdżają animacją.
      await expect.poll(async () => {
        const bottom = await empty.evaluate((el) => Math.max(...[...el.querySelectorAll("button, p, h2, h3")].map((x) => x.getBoundingClientRect().bottom)));
        const bar = await nav.boundingBox();
        // Pasek dojechał na swoje miejsce dopiero, gdy jego dół zrówna się z dołem okna.
        return bar && Math.round(bar.y + bar.height) <= 664 ? Math.round(bar.y - bottom) : -1;
      }, { message: `${route}: odstęp między pustym stanem a dolnym paskiem` }).toBeGreaterThanOrEqual(0);
    });
  }

  test("pusty Grafik: „Cykl” nad paskiem, siatka w pierwszym ekranie i w miejscu po pierwszej zmianie", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-10-07T10:00:00")); // miesiąc bez świąt — etykieta dnia bez nazwy święta
    await page.goto("/grafik");
    await expect(page.getByRole("region", { name: "Pusty miesiąc" })).toBeVisible();
    await expect.poll(() => aboveNav(page, page.getByRole("button", { name: "Cykl", exact: true }))).toBeGreaterThanOrEqual(0);
    await expect(page.getByRole("button", { name: "Nałóż cykl" })).toHaveCount(0);
    const grid = page.getByRole("grid").first();
    const before = (await grid.boundingBox())!.y;
    expect(before).toBeLessThanOrEqual(420);
    // Gdyby siatka podjechała po pierwszej zmianie, następne stuknięcie trafiłoby w inny dzień.
    await page.getByRole("button", { name: /^1 [a-ząćęłńóśźż]+, [a-ząćęłńóśźż]+, wolne$/ }).first().click();
    await expect(page.getByRole("region", { name: "Pusty miesiąc" })).toHaveCount(0);
    expect((await grid.boundingBox())!.y).toBe(before);
  });

  // Pusta lista notatek Dziś jest pod kartami dnia: sam napis, bo jej przycisk wychodził pod pasek.
  test("puste Dziś: „Notatka dnia” w karcie dnia nad paskiem, lista bez drugiego przycisku", async ({ page }) => {
    await page.goto("/dzis");
    await expect(page.getByText("Brak notatek z dzisiaj")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nowa notatka", exact: true }).filter({ visible: true }).and(page.locator("main button"))).toHaveCount(0);
    await expect.poll(() => aboveNav(page, page.getByTestId("today-card").getByRole("button", { name: "Notatka dnia" }))).toBeGreaterThanOrEqual(0);
  });

  test("puste Terminy: jeden „Nowy termin”, nad paskiem (2.4)", async ({ page }) => {
    await page.goto("/przypomnienia");
    await expect(page.getByText("Nie masz żadnych terminów")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nowy termin" })).toHaveCount(1);
  });
});
