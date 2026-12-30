import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { openSection } from "./helpers";

// Krok 2.6: „Dane firmy” — pytanie przy pierwszym dokumencie, te same dane w Ustawieniach i na fakturze.
test("dane firmy: pytanie przy pierwszej wycenie, PDF, Ustawienia i sprzedawca na fakturze @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 3600_000, kind: "ok", topic: null, text: "Piony", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  await openSection(card, "Papiery");
  await card.getByRole("button", { name: "To zlecenie własne" }).click();
  const form = card.getByRole("form", { name: "Nowa pozycja wyceny" });
  await form.getByRole("button", { name: "Robocizna" }).click();
  await form.getByLabel("Nazwa pozycji").fill("Wymiana baterii");
  await form.getByLabel("Cena za jednostkę (zł)").fill("123");
  await form.getByRole("button", { name: "Dodaj" }).click();

  const pdf = card.getByRole("button", { name: /^Wyślij wycenę/ });
  const dialog = page.getByTestId("company-dialog");
  // Zamknięcie okna: dokument nie powstaje, a wycena nie dostaje numeru ani stanu „Wysłana”.
  await pdf.click();
  await expect(dialog).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("[data-testid='company-dialog']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(card.getByTestId("quote-give-number")).toBeVisible();

  await pdf.click();
  await dialog.getByRole("button", { name: "Zapisz i zrób PDF" }).click();
  await expect(dialog.getByText("Wpisz nazwę firmy.")).toBeVisible();
  await expect(dialog.getByLabel("Nazwa firmy")).toBeFocused();
  await dialog.getByLabel("Nazwa firmy").fill("Hydro Jan");
  await dialog.getByLabel("NIP").fill("5260250275");
  await dialog.getByRole("button", { name: "Zapisz i zrób PDF" }).click();
  await expect(dialog.getByLabel("NIP")).toBeFocused();
  await dialog.getByLabel("NIP").fill("5260250274");
  await dialog.getByLabel("Ulica i numer").fill("Lipowa 5");
  await dialog.getByLabel("Kod i miejscowość").fill("30-001 Kraków");
  await dialog.getByLabel("Telefon").fill("600 100 200");
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Zapisz i zrób PDF" }).click()]);
  expect(readFileSync((await file.path())!).subarray(0, 5).toString("latin1")).toBe("%PDF-");

  // Drugi dokument już nie pyta, a faktura ma te same dane.
  await Promise.all([page.waitForEvent("download"), pdf.click()]);
  await card.getByTestId("site-job").getByRole("group", { name: "Status zlecenia" }).getByRole("button", { name: "Zrobione" }).click();
  await card.getByTestId("job-invoice").click();
  await expect(page.getByTestId("invoice-dialog").getByLabel("NIP sprzedawcy")).toHaveValue("5260250274");
  await expect(page.getByTestId("invoice-dialog").getByLabel("Nazwa sprzedawcy")).toHaveValue("Hydro Jan");

  await page.goto("/?settings=praca");
  await expect(page.getByLabel("Nazwa firmy")).toHaveValue("Hydro Jan");
  await expect(page.getByLabel("Telefon", { exact: true })).toHaveValue("600 100 200");

  // Logo: zapis, podgląd po odświeżeniu, usunięcie z „Cofnij” i obraz w PDF.
  const field = page.getByTestId("company-logo");
  await page.getByTestId("company-logo-input").setInputFiles("public/pwa-192.png");
  await expect(field.getByRole("img", { name: "Logo firmy" })).toBeVisible();
  await page.goto("/?settings=praca");
  await expect(field.getByRole("img", { name: "Logo firmy" })).toBeVisible();
  await field.getByRole("button", { name: "Usuń logo" }).click();
  await expect(field.getByRole("img")).toHaveCount(0);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(field.getByRole("img", { name: "Logo firmy" })).toBeVisible();

  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  await card.getByRole("tab", { name: "Zlecenie", exact: true }).click();
  const [withLogo] = await Promise.all([page.waitForEvent("download"), pdf.click()]);
  expect(readFileSync((await withLogo.path())!).toString("latin1")).toContain("/DCTDecode");
});
