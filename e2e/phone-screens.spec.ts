import { test, expect } from "@playwright/test";

// Krok 38a, U2: więcej treści na pierwszym ekranie telefonu.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("Praca: pięć zakładek mieści się na ekranie, a narzędzia ich nie spychają (U2.2, U2.3)", async ({ page }) => {
  await page.goto("/praca");
  const tabs = page.getByTestId("study-view").getByRole("tablist").first();
  await expect(tabs.getByRole("tab", { name: "Nauka" })).toBeInViewport({ ratio: 1 });
  expect(await tabs.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  const before = (await tabs.boundingBox())!.y;

  const toggle = page.getByRole("button", { name: "Narzędzia Pracy" });
  await toggle.click();
  const tools = page.locator("#work-tools");
  await expect(tools.getByRole("button", { name: "Kalkulatory" })).toBeVisible();
  expect((await tabs.boundingBox())!.y).toBe(before);
  // Zamknięcie okna narzędzia chowa panel (zasłaniałby zakładki) i oddaje fokus na klucz.
  await tools.getByRole("button", { name: "Kalkulatory" }).click();
  await expect(page.getByTestId("calculators")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("calculators")).toHaveCount(0);
  await expect(tools).toBeHidden();
  await expect(toggle).toBeFocused();
  // Stuknięcie w treść też go zamyka.
  await toggle.click();
  await page.getByRole("button", { name: "Otwórz Dziennik" }).click();
  await expect(tools).toBeHidden();

  // Escape zaraz po otwarciu zamyka panel, a fokus zostaje na kluczu.
  await page.getByTestId("study-view").getByRole("tab", { name: "Budowa" }).click();
  await toggle.click();
  await expect(tools).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tools).toBeHidden();
  await expect(toggle).toBeFocused();

  // Wejście w Plany nie przesuwa zakładek.
  await tabs.getByRole("tab", { name: "Plany" }).click();
  await expect(page.getByTestId("plans-list").getByRole("button", { name: "Nowa analiza" }).first()).toBeVisible();
  expect((await tabs.boundingBox())!.y).toBe(before);
});

test("Trening: zapis serii na górze, dodawanie planu zwinięte (U2.9)", async ({ page }) => {
  await page.goto("/cwiczenia");
  await page.getByRole("tab", { name: "Trening" }).click();
  await expect(page.getByRole("combobox", { name: "Ćwiczenie" })).toBeInViewport();
  await expect(page.getByLabel("Nazwa dnia planu")).toHaveCount(0);
  await page.getByRole("button", { name: "Nowy dzień planu" }).click();
  await page.getByLabel("Nazwa dnia planu").fill("Nogi");
  await page.locator("fieldset").getByRole("checkbox").first().click();
  await page.getByRole("button", { name: "Dodaj dzień planu" }).click();
  await expect(page.getByTestId("training-plans")).toContainText("Nogi");
  await expect(page.getByLabel("Nazwa dnia planu")).toHaveCount(0);
});

test("Nowy termin: dzień i godzina w jednym rzędzie, okno mieści się na ekranie (U2.10)", async ({ page }) => {
  await page.goto("/przypomnienia");
  await page.getByRole("button", { name: /Nowy termin|Dodaj termin/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nowy termin" });
  // Oba pola mierzone w jednej chwili: okno jeszcze się wsuwa.
  const [day, time] = await dialog.evaluate((d) => ["Dzień przypomnienia", "Godzina przypomnienia"].map((l) => d.querySelector(`[aria-label="${l}"]`)!.getBoundingClientRect().y));
  expect(time).toBe(day);
  expect(await dialog.evaluate((e) => e.scrollHeight)).toBeLessThanOrEqual(844);
});
