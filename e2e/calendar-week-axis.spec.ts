import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { reloadWhenSaved } from "./helpers";

// K3.6: tydzień z osią godzin na xl. Środa 14.10.2026 — kolumna 2 (pn = 0), piątek = kolumna 4.

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-14T10:00:00"));
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test.describe("komputer (xl)", () => {
  test.use({ viewport: { width: 1400, height: 1200 } });

  test("oś tygodnia: termin stoi w swojej kolumnie i godzinie, przeciągnięcie przenosi go na inny dzień i godzinę", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Kalendarz/ }).first().click();

    // Termin na dziś, 15:00.
    await page.getByRole("button", { name: "Dodaj termin" }).click();
    await page.getByLabel("Treść nowej notatki z terminem").fill("spotkanie test");
    await page.getByLabel("Godzina przypomnienia").fill("15:00");
    await page.getByRole("button", { name: /Utwórz notatkę z terminem/ }).click();

    await page.getByRole("radio", { name: "Tydzień", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Tydzień", exact: true })).toHaveAttribute("aria-checked", "true");
    // Siatka miesiąca ustępuje osi (ukryta na xl).
    await expect(page.getByRole("grid", { name: /Kalendarz przypomnień/ })).toBeHidden();

    const wed = page.locator('[data-week-col="2"]');
    const chip = wed.locator('[aria-label^="Edytuj termin: spotkanie test"]');
    await expect(chip).toHaveCount(1);
    await expect(chip).toHaveAttribute("aria-label", "Edytuj termin: spotkanie test, 15:00");

    // Przeciągnięcie: środa 15:00 → piątek 17:00. Oś zaczyna się o 7:00, wiersz to 44 px.
    // Oś może leżeć pod zgięciem: przewijamy, zanim zmierzymy punkty przeciągnięcia.
    await chip.scrollIntoViewIfNeeded();
    const box = await chip.boundingBox();
    const fri = await page.locator('[data-week-col="4"]').boundingBox();
    expect(box && fri).toBeTruthy();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(fri!.x + fri!.width / 2, fri!.y + (17 - 7) * 44 + 10, { steps: 12 });
    await page.mouse.up();

    await expect(page.getByText("Termin przeniesiony na 16 października")).toBeVisible();
    await expect(page.locator('[data-week-col="4"] [aria-label="Edytuj termin: spotkanie test, 17:00"]')).toHaveCount(1);
    await expect(wed.locator('[aria-label^="Edytuj termin: spotkanie test"]')).toHaveCount(0);
  });

  test("stuknięcie w puste miejsce dodaje termin na tę godzinę, Shift+↓ przesuwa o 15 min, strzałka zmienia tydzień (K1, K2)", async ({ page }) => {
    await page.goto("/kalendarz");
    await page.getByRole("radio", { name: "Tydzień", exact: true }).click();
    const fri = page.locator('[data-week-col="4"]');
    await fri.scrollIntoViewIfNeeded();
    // Oś od 7:00, wiersz 44 px: środek wiersza 13:00.
    await fri.click({ position: { x: 40, y: (13 - 7) * 44 + 22 } });
    await expect(page.getByLabel("Godzina przypomnienia")).toHaveValue("13:00");
    await page.getByLabel("Treść nowej notatki z terminem").fill("hurtownia");
    await page.getByRole("button", { name: /Utwórz notatkę z terminem/ }).click();
    const chip = fri.locator('[aria-label^="Edytuj termin: hurtownia"]');
    await expect(chip).toHaveAttribute("aria-label", "Edytuj termin: hurtownia, 13:00");
    await chip.press("Shift+ArrowDown");
    await expect(chip).toHaveAttribute("aria-label", "Edytuj termin: hurtownia, 13:15");

    await expect(page.getByTestId("axis-range")).toHaveText("12–18 października");
    await page.getByRole("button", { name: "Następny zakres: tydzień" }).click();
    await expect(page.getByTestId("axis-range")).toHaveText("19–25 października");
  });

  test("„Trwa”: termin z czasem trwania jest na osi blokiem tej długości, także po przeładowaniu", async ({ page }) => {
    await page.goto("/kalendarz");
    await page.getByRole("button", { name: "Dodaj termin" }).click();
    await page.getByLabel("Treść nowej notatki z terminem").fill("montaż");
    await page.getByLabel("Godzina przypomnienia").fill("10:00");
    await page.getByLabel("Trwa", { exact: true }).selectOption({ label: "1 h 30 min" });
    await page.getByRole("button", { name: /Utwórz notatkę z terminem/ }).click();
    await reloadWhenSaved(page);
    await page.getByRole("radio", { name: "Tydzień", exact: true }).click();

    const col = page.locator('[data-week-col="2"]');
    const block = col.getByRole("button", { name: "Edytuj termin: montaż, 10:00–11:30" });
    await expect(block).toBeVisible();
    // Oś od 7:00, godzina to 44 px: początek 3 godziny niżej, wysokość półtorej.
    await expect.poll(async () => {
      const [b, c] = [await block.boundingBox(), await col.boundingBox()];
      return b && c ? [Math.round(b.y - c.y), Math.round(b.height)] : null;
    }).toEqual([132, 66]);
  });

  test("oś tygodnia przechodzi axe (WCAG 2.2 AA)", async ({ page }) => {
    await page.goto("/kalendarz");
    await page.getByRole("radio", { name: "Tydzień", exact: true }).click();
    await expect(page.locator('[data-week-col="2"]')).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 834, height: 1112 } });

  test("oś 3 dni: trzy kolumny od wybranego dnia, okno stoi przy wyborze dnia w środku, axe (K2)", async ({ page }) => {
    await page.goto("/kalendarz");
    await page.getByRole("radio", { name: "3 dni" }).click();
    await expect(page.locator("[data-week-col]")).toHaveCount(3);
    await expect(page.getByTestId("axis-range")).toHaveText("14–16 października");
    await page.getByRole("button", { name: "piątek, 16 października" }).first().click();
    await expect(page.getByTestId("axis-range")).toHaveText("14–16 października");
    await page.getByRole("button", { name: "Następny zakres: 3 dni" }).click();
    await expect(page.getByTestId("axis-range")).toHaveText("17–19 października");
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("telefon", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("osi kilku dni nie ma, a stuknięcie w godzinę na osi dnia dodaje termin (K1) @mobile", async ({ page }) => {
    await page.goto("/kalendarz");
    // Telefon ma własny wybór „Miesiąc / Tydzień / Lista” (siatka dni); czekamy na niego, bo na pustym ekranie osi też nie ma.
    await expect(page.getByRole("radiogroup", { name: "Widok na telefonie" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "3 dni" })).toHaveCount(0);
    await expect(page.locator("[data-week-col]")).toHaveCount(0);
    await page.getByRole("radio", { name: "Oś godzin" }).or(page.getByRole("button", { name: "Oś godzin" })).first().click();
    // Puste godziny są zwinięte (2.7): odcinek z 16:00 trzeba najpierw rozwinąć.
    await page.getByRole("button", { name: /–21:00 wolne$/ }).click();
    await page.getByRole("button", { name: "Dodaj termin o 16:00" }).click();
    await expect(page.getByLabel("Godzina przypomnienia")).toHaveValue("16:00");
  });
});
