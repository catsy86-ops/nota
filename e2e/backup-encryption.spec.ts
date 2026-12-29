import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// Krok 30: hasło ustawione raz szyfruje każdą pełną kopię; po przeładowaniu klucz dalej działa, a kod awaryjny otwiera plik.

test.use({ viewport: { width: 390, height: 844 } });
const PW = "koparka-na-budowie-2026";

const download = async (page: Page) => {
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Pobierz pełną kopię teraz" }).click()]);
  return { name: d.suggestedFilename(), path: (await d.path())! };
};
const axe = async (page: Page) => {
  await page.waitForTimeout(600); // czas: wjazd okna — axe w trakcie liczy kontrast z półprzezroczystości
  const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(" ")}`)).toEqual([]);
};

test("szyfrowanie wszystkich kopii: włączenie, kopia po przeładowaniu, przywrócenie kodem awaryjnym, wyłączenie", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/?settings=kopia");
  const card = page.getByTestId("backup-seal");
  await expect(card).toContainText("Wyłączone");
  await card.getByRole("button", { name: "Ustaw hasło kopii" }).click();

  const setup = page.getByRole("dialog", { name: "Ustaw hasło kopii" });
  await setup.getByLabel("Hasło kopii").fill(PW);
  await expect(setup.getByRole("button", { name: "Dalej" })).toBeDisabled();
  await setup.getByLabel("Powtórz hasło").fill(PW);
  await axe(page);
  await setup.getByRole("button", { name: "Dalej" }).click();

  const codeStep = page.getByRole("dialog", { name: "Zapisz kod awaryjny kopii" });
  const code = (await codeStep.getByTestId("recovery-code").textContent())!.trim();
  await expect(codeStep.getByRole("button", { name: "Włącz szyfrowanie" })).toBeDisabled();
  await codeStep.getByRole("checkbox").click();
  await axe(page);
  await codeStep.getByRole("button", { name: "Włącz szyfrowanie" }).click();
  await expect(card).toContainText("Włączone");
  await expect(page.getByTestId("backup-encrypt")).toHaveCount(0);

  await page.goto("/?settings=kopia");
  await expect(card).toContainText("Włączone");
  const sealed = await download(page);
  expect(sealed.name).toContain("-szyfrowana.json");
  const text = await readFile(sealed.path, "utf8");
  expect(text).toContain('"v":2');
  expect(text).not.toContain('"notes"');

  await page.getByTestId("restore-password").fill(code);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Przywróć z pliku kopii" }).click()]);
  await chooser.setFiles(sealed.path);
  await expect(page.getByRole("alertdialog", { name: "Przywrócić tę kopię?" })).toBeVisible();
  await page.getByRole("button", { name: "Anuluj" }).click();

  await card.getByRole("button", { name: "Wyłącz szyfrowanie" }).click();
  await expect(card).toContainText("Wyłączone");
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(card).toContainText("Włączone");
  await card.getByRole("button", { name: "Wyłącz szyfrowanie" }).click();
  await expect(card).toContainText("Wyłączone");
  expect((await readFile((await download(page)).path, "utf8"))).toContain('"notes"');
});
