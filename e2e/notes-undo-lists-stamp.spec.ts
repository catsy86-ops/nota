import { test, expect } from "@playwright/test";
import { editorBody, expectEditorText } from "./helpers/editor";

/** NN-1…NN-3 planu ostatecznego: Cofnij/Ponów w edytorze, szablony list, data i godzina w nowej notatce. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

const STAMP = /\d{1,2} (sty|lut|mar|kwi|maj|cze|lip|sie|wrz|paź|lis|gru) \d{4}, \d{2}:\d{2}/;

test("edytor notatki: „Wycofaj zmianę” cofa tekst i zamianę na listę, „Ponów zmianę” przywraca", async ({ page }) => {
  const title = `E2E-cofnij ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await editorBody(page).fill("mleko");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByRole("heading", { name: title }).click();
  const body = editorBody(page);
  const undo = page.getByRole("button", { name: "Wycofaj zmianę" });
  const redo = page.getByRole("button", { name: "Ponów zmianę" });

  await body.fill("mleko\nchleb");
  await expectEditorText(body, "mleko\nchleb");
  await undo.click();
  await expectEditorText(body, "mleko");
  await redo.click();
  await expectEditorText(body, "mleko\nchleb");

  await page.getByRole("button", { name: "Zamień na listę" }).click();
  await expect(page.getByLabel("Odhacz: chleb")).toBeVisible();
  await undo.click();
  await expectEditorText(body, "mleko\nchleb");
  await expect(page.getByLabel("Odhacz: chleb")).toHaveCount(0);
});

test("szablony: „Listy” → „Zakupy” tworzy listę z działami", async ({ page }) => {
  await page.getByText("Zapisz notatkę...").click();
  await page.getByRole("button", { name: "Listy" }).click();
  await page.getByRole("menuitem", { name: "Zakupy" }).click();
  const tile = page.locator("[data-note-id]").filter({ hasText: "Warzywa i owoce" }).first();
  await expect(tile).toBeVisible();
  await expect(tile).toContainText("pomidory");
  // 5 działów + 10 pozycji; na kaflu widać pierwsze, reszta jako „+11 więcej”.
  await expect(tile).toContainText("0/15");
});

test("nowa notatka: 🕒 wstawia datę i godzinę, menu „/” ma „Data i godzina”", async ({ page }) => {
  await page.getByText("Zapisz notatkę...").click();
  const body = editorBody(page);
  await body.fill("wizyta ");
  await page.getByRole("button", { name: "Wstaw datę i godzinę" }).click();
  await expectEditorText(body, new RegExp(`^wizyta ${STAMP.source}$`));

  // Całe zapytanie naraz: przy pisaniu znak po znaku pierwsze litery po „/” gubiły się w trakcie otwierania menu.
  await body.fill("start /czas");
  await body.press("End");
  const menu = page.getByRole("listbox", { name: "Wstaw blok" });
  await menu.getByRole("option", { name: /Data i godzina/ }).click();
  await expectEditorText(body, new RegExp(`^start ${STAMP.source}$`));
});

test("edytor notatki: „Poprzednia wersja” przywraca treść sprzed ostatniej edycji, „Wycofaj zmianę” wraca", async ({ page }) => {
  const title = `E2E-wersja ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await editorBody(page).fill("stara treść");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByRole("heading", { name: title }).click();
  await editorBody(page).fill("nowa treść");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByRole("heading", { name: title }).click();
  const body = editorBody(page);
  await expectEditorText(body, "nowa treść");
  await page.getByRole("button", { name: "Poprzednia wersja" }).click();
  await expectEditorText(body, "stara treść");
  await page.getByRole("button", { name: "Wycofaj zmianę" }).click();
  await expectEditorText(body, "nowa treść");
});
