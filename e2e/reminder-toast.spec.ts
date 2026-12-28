import { test, expect, type Page } from "@playwright/test";

/** Notatka z przypomnieniem `inMs` od teraz (ujemne = zaległe), wpisana przed startem aplikacji. */
async function seedReminder(page: Page, title: string, inMs: number) {
  await page.addInitScript(({ title, inMs }) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const now = Date.now();
    localStorage.setItem("kaczy-notes-data", JSON.stringify([{
      id: "r1", title, content: "", color: "default", pinned: false, archived: false, trashed: false,
      trashedAt: null, labels: [], reminder: now + inMs, priority: "none", images: [], checklist: [],
      folderId: null, order: 0, createdAt: now, updatedAt: now,
    }]));
  }, { title, inMs });
}

test("zaległe przypomnienie: odłożenie z menu zamyka okienko", async ({ page }) => {
  await seedReminder(page, "Opłacić prąd", -60 * 60 * 1000);
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Opłacić prąd" });
  await expect(toast).toBeVisible();
  await expect(toast).toContainText(/dziś|wczoraj/);

  await toast.getByRole("button", { name: "Odłóż" }).click();
  await page.getByRole("menuitem", { name: "Za 10 minut" }).click();
  await expect(toast).toHaveCount(0);
  // Termin przesunięty w przyszłość — notatka nie jest już zaległa.
  await page.goto("/przypomnienia");
  await expect(page.getByText("Zaległe")).toHaveCount(0);
});

test.describe("telefon", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("przypomnienie czeka na zamknięcie edytora, potem jeden niski wiersz u góry", async ({ page }) => {
    test.slow();
    await seedReminder(page, "Zadzwonić do kadr", 4000);
    await page.goto("/");
    await page.getByText("Zadzwonić do kadr").click();
    await expect(page.getByRole("dialog")).toBeVisible();

    // Sprawdzenie terminów co 15 s.
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Zadzwonić do kadr" });
    await page.waitForTimeout(20_000); // czas: terminy są sprawdzane co 15 s, a dymka ma nie być
    await expect(toast).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(toast).toBeVisible();
    const box = (await toast.boundingBox())!;
    expect(box.y).toBeLessThan(40);
    expect(box.height).toBeLessThan(72);
    // Od krawędzi do krawędzi, ale w ekranie: strzałka po prawej była kiedyś ucięta.
    expect(box.width).toBeGreaterThan(350);
    expect(box.x + box.width).toBeLessThanOrEqual(390 - 12);
    const arrow = (await toast.getByRole("button", { name: "Rozwiń przypomnienie" }).boundingBox())!;
    expect(arrow.x + arrow.width).toBeLessThanOrEqual(390 - 12);

    await toast.getByRole("button", { name: "Rozwiń przypomnienie" }).click();
    await expect(toast.getByRole("button", { name: "Odłóż" })).toBeVisible();
    await toast.getByRole("button", { name: "Gotowe" }).click();
    await expect(toast).toHaveCount(0);
  });
});

test("kilka zaległych naraz: jeden zbiorczy dymek z „Zobacz” prowadzi do Przypomnień", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const now = Date.now();
    const base = { content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: now, updatedAt: now };
    localStorage.setItem("kaczy-notes-data", JSON.stringify([
      { ...base, id: "a", title: "Rachunek za wodę", reminder: now - 3600_000 },
      { ...base, id: "b", title: "Przegląd auta", reminder: now - 7200_000 },
      { ...base, id: "c", title: "Kupić filtry", reminder: now - 60_000 },
    ]));
  });
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "3 przypomnienia czekają" });
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("Rachunek za wodę");
  // Bez osobnych dymków dla każdej notatki.
  await expect(page.locator("[data-sonner-toast]").filter({ has: page.getByRole("button", { name: "Odłóż", exact: true }) })).toHaveCount(0);
  // Zbiorczy dymek ma „Odłóż wszystkie o godzinę” i „Zobacz”.
  await expect(toast.getByRole("button", { name: "Odłóż wszystkie o godzinę" })).toBeVisible();
  await toast.getByRole("button", { name: "Zobacz" }).click();
  await expect(page).toHaveURL(/\/przypomnienia/);
});

test("zaległy termin: „Gotowe” na liście odhacza bez otwierania notatki, Cofnij przywraca", async ({ page }) => {
  await seedReminder(page, "Zapłacić czynsz", -2 * 60 * 60 * 1000);
  await page.goto("/przypomnienia");
  await page.locator('[data-reminders-list] [data-note-id-wrap="r1"]').getByRole("button", { name: "Gotowe" }).click();
  await expect(page).toHaveURL(/\/przypomnienia/);
  await expect(page.getByRole("region", { name: /Zaległe|Przegapione/ })).toHaveCount(0);
  await page.getByRole("listitem").filter({ hasText: "Przypomnienie odhaczone" }).getByRole("button", { name: "Cofnij" }).click();
  await expect(page.getByRole("region", { name: /Zaległe|Przegapione/ })).toBeVisible();
});

test("kilka zaległych naraz: „Odłóż wszystkie o godzinę” odkłada wszystkie, jedno „Cofnij” przywraca (2.3)", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const now = Date.now();
    const base = { content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: now, updatedAt: now, favorite: undefined };
    localStorage.setItem("kaczy-notes-data", JSON.stringify([
      { ...base, id: "a", title: "Rachunek za wodę", reminder: now - 3600_000 },
      { ...base, id: "b", title: "Przegląd auta", reminder: now - 7200_000 },
      { ...base, id: "c", title: "Kupić filtry", reminder: now - 60_000 },
    ]));
  });
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "3 przypomnienia czekają" });
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "Odłóż wszystkie o godzinę" }).click();
  const done = page.locator("[data-sonner-toast]").filter({ hasText: "Odłożono 3 o godzinę" });
  await expect(done).toBeVisible();
  await done.getByRole("button", { name: "Cofnij" }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Odłożono 3 o godzinę" })).toHaveCount(0);
});

test("zaległy termin dzwoni raz: po ponownym otwarciu dymek nie wraca (U1.1)", async ({ page }) => {
  await seedReminder(page, "Przegląd kotła", -2 * 60 * 60 * 1000);
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Przegląd kotła" });
  await expect(toast).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.locator('[data-note-id="r1"]')).toBeVisible();
    await page.waitForTimeout(1000); // czas: brak dymku trzeba odczekać, bo sprawdzenie terminów rusza zaraz po wczytaniu
    await expect(toast).toHaveCount(0);
  }
});

test("telefon: dymek ustępuje nowej notatce i nie zasłania tytułu (U1.2)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedReminder(page, "Przegląd kotła", -2 * 60 * 60 * 1000);
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Przegląd kotła" });
  await expect(toast).toBeVisible();
  await page.getByRole("button", { name: /Nowa notatka|Dodaj/ }).last().click();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
  await expect(toast).toHaveCount(0);
});

test("„Otwórz” w dymku: notatka ze zdjęciem otwiera edytor, a nie podgląd zdjęcia, też w trybie zaznaczania", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const now = Date.now();
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const base = { content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], priority: "none", checklist: [], folderId: null, order: 0, createdAt: now, updatedAt: now };
    localStorage.setItem("kaczy-notes-data", JSON.stringify([
      { ...base, id: "r1", title: "Przegląd kotła", images: [png], reminder: now - 3600_000 },
      { ...base, id: "x", title: "Inna notatka", images: [], reminder: null },
    ]));
  });
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Przegląd kotła" });
  await expect(toast).toBeVisible();
  await expect(page.locator('[data-note-id-wrap="r1"]').getByRole("button", { name: /Powiększ obraz/ })).toBeVisible();
  await page.locator('[data-note-id-wrap="x"]').hover();
  await page.locator('[data-note-id-wrap="x"]').getByRole("button", { name: /Zaznacz/ }).first().click();
  await toast.getByRole("button", { name: "Otwórz" }).click();
  await expect(page.getByPlaceholder("Treść notatki...")).toBeVisible();
  await expect(page.getByRole("button", { name: /Odznacz/ })).toHaveCount(0);
});
