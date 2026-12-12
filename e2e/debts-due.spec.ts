import { test, expect, type Page } from "@playwright/test";
import { gotoWhenSaved } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

/** Formularz Długów zwija się do „Nowy wpis” (plan 3.6); otwiera go pusty stan albo przycisk „Nowy wpis”. */
async function openDebtForm(page: Page) {
  const form = page.getByRole("form", { name: "Nowy wpis" });
  const open = page.getByRole("button", { name: /^(Nowy wpis|Dodaj pierwszy wpis)$/ }).first();
  // W7.4: na szerokim ekranie z wpisami formularz stoi w prawej kolumnie bez przycisku — czekamy na jedno z dwóch.
  await expect(form.or(open)).toBeVisible();
  if (await form.isVisible()) return form;
  await open.click();
  await expect(form).toBeVisible();
  return form;
}

test("długi: termin zwrotu tworzy notatkę z przypomnieniem w Terminach", async ({ page }) => {
  const person = `Dłużnik ${Date.now()}`;
  const tomorrow = new Date(Date.now() + 86_400_000);
  const due = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

  await page.goto("/dlugi");
  const form = await openDebtForm(page);
  await form.getByRole("radio", { name: "Pożyczka dla", exact: true }).click();
  await form.getByLabel("Kto").fill(person);
  await form.getByLabel("Kwota", { exact: true }).fill("120");
  await form.getByLabel(/Termin zwrotu/).fill(due);
  await form.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.getByText(/Pożyczka dla: /).first()).toBeVisible();

  await gotoWhenSaved(page, "/przypomnienia");
  await expect(page.getByText(`Zwrot od ${person}: 120,00 zł`).first()).toBeVisible();
});

test("długi: termin w przeszłości jest odrzucany", async ({ page }) => {
  await page.goto("/dlugi");
  const form = await openDebtForm(page);
  await form.getByRole("radio", { name: "Pożyczka dla", exact: true }).click();
  await form.getByLabel("Kto").fill("Przeszły");
  await form.getByLabel("Kwota", { exact: true }).fill("10");
  await form.getByLabel(/Termin zwrotu/).fill("2020-01-01");
  await form.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.getByRole("alert")).toContainText("Termin zwrotu nie może być w przeszłości.");
});

async function addLentWithDue(page: import("@playwright/test").Page, person: string) {
  const tomorrow = new Date(Date.now() + 86_400_000);
  const due = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  await page.goto("/dlugi");
  const form = await openDebtForm(page);
  await form.getByRole("radio", { name: "Pożyczka dla", exact: true }).click();
  await form.getByLabel("Kto").fill(person);
  await form.getByLabel("Kwota", { exact: true }).fill("120");
  await form.getByLabel(/Termin zwrotu/).fill(due);
  await form.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.getByText(/Pożyczka dla: /).first()).toBeVisible();
}

test("długi: oddanie w całości zdejmuje termin zwrotu z notatki (1.1)", async ({ page }) => {
  const person = `Spłacający ${Date.now()}`;
  await addLentWithDue(page, person);
  await gotoWhenSaved(page, "/przypomnienia");
  await expect(page.getByText(`Zwrot od ${person}: 120,00 zł`).first()).toBeVisible();

  await page.goto("/dlugi");
  await page.getByRole("button", { name: new RegExp(person) }).click();
  await page.getByRole("button", { name: /Zwrot całości/ }).click();

  await gotoWhenSaved(page, "/przypomnienia");
  await expect(page.getByText(`Zwrot od ${person}: 120,00 zł`)).toHaveCount(0);
});

test("długi: usunięcie wpisu z terminem pyta o przypomnienie; „Zostaw” je zachowuje (D-4)", async ({ page }) => {
  const person = `Pytający ${Date.now()}`;
  await addLentWithDue(page, person);

  await gotoWhenSaved(page, "/dlugi");
  await page.getByRole("button", { name: new RegExp(person) }).click();
  await page.getByRole("button", { name: /^Usuń wpis: / }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Usunąć też przypomnienie o zwrocie?");
  await dialog.getByRole("button", { name: "Zostaw przypomnienie" }).click();

  await gotoWhenSaved(page, "/przypomnienia");
  await expect(page.getByText(`Zwrot od ${person}: 120,00 zł`).first()).toBeVisible();
});
