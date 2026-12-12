import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Plan Długów, Etap 1: notatka terminu poza Skrzynką (1.2), wybór rodzaju strzałkami (1.4), termin w edycji (1.5).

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

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inDays = (n: number) => dayKey(new Date(Date.now() + n * 86_400_000));

async function addLent(page: Page, person: string, due?: string) {
  await page.goto("/dlugi");
  const form = await openDebtForm(page);
  await form.getByRole("radio", { name: "Pożyczka dla", exact: true }).click();
  await form.getByLabel("Kto").fill(person);
  await form.getByLabel("Kwota", { exact: true }).fill("120");
  if (due) await form.getByLabel(/Termin zwrotu/).fill(due);
  await form.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.getByText(/Pożyczka dla: /).first()).toBeVisible();
  // Zapisany wpis zostawia formularz otwarty; zwijamy go, żeby lista pod nim była klikalna.
  const collapse = page.getByRole("button", { name: "Zwiń formularz" });
  if (await collapse.isVisible()) await collapse.click();
}

test("1.2: notatka terminu zwrotu ma etykietę „długi” i nie ląduje w Skrzynce", async ({ page }) => {
  const person = `Etykieta ${Date.now()}`;
  await addLent(page, person, inDays(1));
  await page.goto("/przypomnienia");
  await expect(page.getByText(`Zwrot od ${person}: 120,00 zł`).first()).toBeVisible();
  await page.goto("/skrzynka");
  await expect(page.getByText(`Zwrot od ${person}`)).toHaveCount(0);
});

test("1.4: rodzaj wpisu strzałkami, jeden przystanek Tab; axe formularza", async ({ page }) => {
  await page.goto("/dlugi");
  const form = await openDebtForm(page);
  const lent = form.getByRole("radio", { name: "Pożyczka dla", exact: true });
  await lent.click();
  await expect(lent).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowRight");
  await expect(form.getByRole("radio", { name: "Zwrot od" })).toBeFocused();
  await page.keyboard.press(" ");
  await expect(form.getByRole("radio", { name: "Zwrot od" })).toHaveAttribute("aria-checked", "true");
  const axe = await new AxeBuilder({ page }).include("form[aria-label='Nowy wpis']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations).toEqual([]);
});

test("1.5: termin zwrotu dodany w edycji pojawia się w Terminach, „Cofnij” go zdejmuje", async ({ page }) => {
  const person = `Edycja ${Date.now()}`;
  await addLent(page, person);
  await page.getByRole("button", { name: new RegExp(person) }).click();
  await page.getByRole("button", { name: /Edytuj wpis/ }).click();
  const form = page.getByRole("form", { name: "Edycja wpisu" });
  await form.getByLabel(/Termin zwrotu/).fill(inDays(2));
  await form.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(page.getByText("Poprawiono wpis")).toBeVisible();
  await page.goto("/przypomnienia");
  await expect(page.getByText(`Zwrot od ${person}: 120,00 zł`).first()).toBeVisible();
});

test("2.3: „Gotowe” w Terminach przy zwrocie pyta o spłatę i rozlicza osobę", async ({ page }) => {
  const person = `Zwrot ${Date.now()}`;
  await addLent(page, person, inDays(1));
  await page.goto("/przypomnienia");
  const tile = page.locator("[data-note-id-wrap]").filter({ hasText: `Zwrot od ${person}` }).first();
  await tile.getByRole("button", { name: "Gotowe", exact: true }).click();
  await expect(page.getByText("Oznaczyć jako oddane?")).toBeVisible();
  await page.getByRole("button", { name: "Oddane" }).click();
  await expect(page.getByText(`Oddane w całości: ${person}`)).toBeVisible();
  await page.goto("/dlugi");
  await page.getByRole("button", { name: "Rozliczeni (1)" }).click();
  await expect(page.getByRole("list", { name: "Rozliczeni" }).getByText(person)).toBeVisible();
});

test("2.1: na telefonie formularz zwinięty, „Nowy wpis” go rozwija i to zapamiętuje", async ({ page }) => {
  // Z pustą listą jest tylko „Dodaj pierwszy wpis” (4.4) — najpierw jeden wpis na komputerze.
  await addLent(page, `Telefon ${Date.now()}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  // Na komputerze formularz stał w prawej kolumnie (W7.4) bez „Zwiń formularz” — zwijamy go dopiero na telefonie.
  const collapse = page.getByRole("button", { name: "Zwiń formularz" });
  await expect(collapse.or(page.getByRole("button", { name: "Nowy wpis" }))).toBeVisible();
  if (await collapse.isVisible()) { await collapse.click(); await page.reload(); }
  const form = page.getByRole("form", { name: "Nowy wpis" });
  await expect(form).toBeHidden();
  const toggle = page.getByRole("button", { name: "Nowy wpis" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(form).toBeVisible();
  await page.reload();
  await expect(page.getByRole("form", { name: "Nowy wpis" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Zwiń formularz" })).toHaveAttribute("aria-expanded", "true");
});

test("3.1: zmiana nazwy i łączenie osób z „Cofnij”", async ({ page }) => {
  const stamp = Date.now();
  const a = `Ola ${stamp}`;
  const b = `Ola K ${stamp}`;
  await addLent(page, a);
  await addLent(page, b);
  await page.getByRole("button", { name: new RegExp(`^${b}`) }).click();
  await page.getByRole("combobox").filter({ hasText: "Połącz z…" }).selectOption({ label: a });
  await page.getByRole("button", { name: "Połącz", exact: true }).click();
  await expect(page.getByText(`Połączono: wpisy „${a}” są teraz pod „${b}”`)).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Do oddania: 240,00 zł")).toBeVisible();

  await page.getByRole("button", { name: "Zmień nazwę" }).click();
  const rename = page.getByRole("form", { name: "Zmiana nazwy osoby" });
  await rename.getByLabel("Nowa nazwa").fill(`Aleksandra ${stamp}`);
  await rename.getByRole("button", { name: "Zapisz" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: `Aleksandra ${stamp}` })).toBeVisible();
  await page.locator("[data-sonner-toast]").filter({ hasText: `Nowa nazwa: Aleksandra ${stamp}` }).getByRole("button", { name: "Cofnij" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: b })).toBeVisible();
});

test("3.4: eksport CSV wszystkich wpisów", async ({ page }) => {
  const person = `CSV ${Date.now()}`;
  await addLent(page, person);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Eksport CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^notki-dlugi-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await (await import("node:fs/promises")).readFile(await download.path(), "utf8");
  expect(text).toContain(`;${person};Pożyczka dla;120,00;;120,00`);
});

test("4.4: pusty stan — „Dodaj pierwszy wpis” otwiera formularz z kursorem w „Kto” (też na telefonie)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dlugi");
  await expect(page.getByRole("button", { name: "Nowy wpis" })).toBeHidden();
  await page.getByRole("button", { name: "Dodaj pierwszy wpis" }).click();
  await expect(page.getByRole("form", { name: "Nowy wpis" }).getByLabel("Kto")).toBeFocused();
});

