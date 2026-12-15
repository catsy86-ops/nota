import { test, expect } from "@playwright/test";
import { editorBody, expectEditorText } from "./helpers/editor";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

test("menu „/” wstawia nagłówek i zadanie w nowej notatce", async ({ page }) => {
  await page.getByText("Zapisz notatkę...").click();
  const body = editorBody(page);
  await body.click();

  await body.pressSequentially("/naglo");
  const menu = page.getByRole("listbox", { name: "Wstaw blok" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("option")).toHaveCount(3);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expectEditorText(body, "## ");

  await body.pressSequentially("Plan\n/zad");
  await page.keyboard.press("Enter");
  await expectEditorText(body, "## Plan\n- [ ] ");
});

test("Esc chowa menu „/”, a adres z ukośnikami go nie otwiera", async ({ page }) => {
  await page.getByText("Zapisz notatkę...").click();
  const body = editorBody(page);
  await body.click();

  await body.pressSequentially("/kod");
  const menu = page.getByRole("listbox", { name: "Wstaw blok" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expectEditorText(body, "/kod");

  await body.fill("");
  await body.pressSequentially("https://example.com/kod");
  await expect(menu).toBeHidden();
});

test("menu „/” działa też przy edycji istniejącej notatki", async ({ page }) => {
  const title = `Slash ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByText(title).click();
  const body = editorBody(page);
  await body.click();
  await body.pressSequentially("/cyt");
  await expect(page.getByRole("listbox", { name: "Wstaw blok" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expectEditorText(body, "> ");
});

test("menu „/” wstawia tabelę, callout i blok zwijany, a kafel je renderuje", async ({ page }) => {
  const title = `Bloki ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  const body = editorBody(page);
  await body.click();

  await body.pressSequentially("/tabe");
  await page.keyboard.press("Enter");
  await expectEditorText(body, "| Kolumna 1 | Kolumna 2 |\n| --- | --- |\n|  |  |");

  await body.press("Control+End");
  await body.pressSequentially("\n\n/callo");
  await page.keyboard.press("Enter");
  await body.pressSequentially("Termin");
  await expectEditorText(body, /> \[!info\] Termin\n> $/);

  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  const card = page.getByRole("article", { name: title });
  await expect(card.locator("table th")).toHaveCount(2);
  await expect(card.getByRole("note")).toContainText("Termin");
});

test("„/link” w notatce z tytułem nadaje akapitowi ^id i kopiuje [[Tytuł#^id]] (N5 planu rozwoju)", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "uprawnienia schowka tylko w Chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const title = `Akapity ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByText(title).click();
  const body = editorBody(page);
  await body.click();
  await body.pressSequentially("Zawór przy szafce /link");
  const menu = page.getByRole("listbox", { name: "Wstaw blok" });
  await expect(menu.getByRole("option", { name: /Link do tego akapitu/ })).toBeVisible();
  await menu.getByRole("option", { name: /Link do tego akapitu/ }).click();

  await expectEditorText(body, "Zawór przy szafce ^zawór-przy-szafce");
  const link = `[[${title}#^zawór-przy-szafce]]`;
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: `Skopiowano ${link}` })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
});

test("w kompozytorze nowej notatki „/link” nie ma (bez tytułu link nie ma celu)", async ({ page }) => {
  await page.getByText("Zapisz notatkę...").click();
  const body = editorBody(page);
  await body.click();
  await body.pressSequentially("Tekst /link");
  await expect(page.getByRole("option", { name: /Link do tego akapitu/ })).toHaveCount(0);
});
