import { test, expect } from "@playwright/test";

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

test("pusty Archiwum: „Nowa notatka” otwiera kompozytor", async ({ page }) => {
  await page.goto("/archiwum");
  await page.getByRole("button", { name: "Nowa notatka" }).first().click();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
});

test("pusta lista Notatek: przycisk „Napisz pierwszą notatkę” otwiera kompozytor (N-3)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Zacznij tworzyć").first()).toBeVisible();
  await page.getByRole("button", { name: "Napisz pierwszą notatkę" }).first().click();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
});

test.describe("telefon 390×664: pusty ekran mieści się nad dolnym paskiem (2.5)", () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  // Widoki, w których pusty stan jest całym ekranem. Dziś, Grafik, Praca i Ćwiczenia mają pod główką własne karty.
  for (const route of ["/", "/tydzien", "/archiwum", "/kosz", "/przypomnienia", "/skrzynka", "/etykieta/pusta", "/dlugi"]) {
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

  test("puste Terminy: jeden „Nowy termin”, nad paskiem (2.4)", async ({ page }) => {
    await page.goto("/przypomnienia");
    await expect(page.getByText("Nie masz żadnych terminów")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nowy termin" })).toHaveCount(1);
  });
});
