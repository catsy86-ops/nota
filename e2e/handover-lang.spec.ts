import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openHandover } from "./helpers";

// Krok 56a: protokół odbioru w języku klienta. Aplikacja zostaje po polsku, wybór pamięta budowa.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.study.companyName.v1", JSON.stringify("Instalacje Kowalski"));
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const e = { topic: null, site: "Musterweg 5", checked: [], images: [] };
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Musterweg 5",
      journal: [
        { ...e, id: "a", at: Date.now() - 3600_000, kind: "ok", text: "", test: { medium: "water", bar: 6, minutes: 30, drop: 0, ok: true } },
        { ...e, id: "p", at: Date.now() - 1800_000, kind: "problem", text: "Nieszczelna rewizja" },
      ],
    }));
  });
  await page.setViewportSize({ width: 390, height: 844 });
});

const openCard = async (page: import("@playwright/test").Page) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByTestId("study-journal").getByRole("button", { name: "Musterweg 5: karta budowy" }).click();
  return page.getByTestId("site-card");
};

test("protokół po niemiecku: PDF, lista polskich tekstów, wydruk i wybór zapamiętany na budowie", async ({ page }, info) => {
  const dialog = await openHandover(await openCard(page));
  await expect(dialog.getByRole("button", { name: "Polski", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByTestId("doc-lang-left")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Niemiecki" }).click();
  await expect(dialog.getByRole("button", { name: "Niemiecki" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByTestId("doc-lang-left")).toContainText("„Nieszczelna rewizja”");
  const axe = await new AxeBuilder({ page }).include("[data-testid=handover-dialog]").analyze();
  expect(axe.violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("okno.png") });

  const download = page.waitForEvent("download", { timeout: 30000 });
  await dialog.getByRole("button", { name: "Wyślij PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Abnahmeprotokoll - Musterweg 5.pdf");
  await file.saveAs(info.outputPath("protokol.pdf"));

  // Wydruk bierze ten sam wybór.
  await page.evaluate(() => { window.print = () => {}; });
  await dialog.getByRole("button", { name: "Drukuj" }).click();
  const paper = page.getByTestId("handover-print").locator("article");
  await expect(paper).toHaveAttribute("lang", "de");
  await expect(paper).toContainText("Abnahmeprotokoll Sanitärinstallation");
  await expect(paper).toContainText("Dichtheitsprüfung (Wasser, 6 bar, 30 min, Druckabfall 0 bar): dicht");
});

test("protokół próby po angielsku; wybór jest wspólny z protokołem odbioru", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");
  await page.locator("[data-journal-entry]").filter({ hasText: "Próba szczelności" }).getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: /Protokół próby/ }).click();
  const dialog = page.getByTestId("test-protocol");
  await dialog.getByRole("button", { name: "Angielski" }).click();
  const download = page.waitForEvent("download", { timeout: 30000 });
  await dialog.getByTestId("test-protocol-pdf").click();
  expect((await download).suggestedFilename()).toBe("Leak test certificate - Musterweg 5.pdf");
  await expect(dialog).toHaveCount(0);

  await journal.getByRole("button", { name: "Musterweg 5: karta budowy" }).click();
  const handover = await openHandover(page.getByTestId("site-card"));
  await expect(handover.getByRole("button", { name: "Angielski" })).toHaveAttribute("aria-pressed", "true");
});
