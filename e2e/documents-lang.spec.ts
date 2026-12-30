import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { inCard, openJournalTool, skipCompanyQuestion } from "./helpers";

// Krok 56a: raport, wycena i zamówienie w języku klienta. Wybór pamięta budowa, notatka z raportu zostaje po polsku.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const e = { topic: null, site: "Musterweg 5", checked: [], images: [] };
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Musterweg 5",
      journal: [
        { ...e, id: "a", at: Date.now() - 3600_000, kind: "ok", text: "", fittings: [{ name: "Kolano 16", qty: 4 }], pipes: [{ name: "Rura PEX 16×2", cm: 2450 }] },
        { ...e, id: "p", at: Date.now() - 1800_000, kind: "problem", text: "Nieszczelna rewizja" },
      ],
    }));
  });
  await skipCompanyQuestion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
});

test("raport po niemiecku: podgląd, PDF i zapamiętany język; zamówienie w tym samym języku", async ({ page }, info) => {
  await page.getByTestId("study-journal").getByRole("button", { name: "Raport" }).click();
  const report = page.getByTestId("journal-report");
  await report.getByRole("button", { name: "Niemiecki" }).click();
  const paper = report.locator("article");
  await expect(paper).toHaveAttribute("lang", "de");
  await expect(paper).toContainText("14. Oktober 2026");
  await expect(paper).toContainText("Formstücke: Winkel 16 × 4");
  await expect(report.getByTestId("doc-lang-left")).toContainText("„Nieszczelna rewizja”");
  expect((await new AxeBuilder({ page }).include("[data-testid=journal-report]").analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("raport.png") });

  const download = page.waitForEvent("download", { timeout: 30000 });
  await report.getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("menuitem", { name: "PDF raportu (plik)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Baustellenbericht - Musterweg 5 — 14. Oktober 2026.pdf");
  await file.saveAs(info.outputPath("raport.pdf"));
  // Esc w trakcie znikania menu „Więcej” trafia w menu, a okno raportu zostaje otwarte.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(report).toHaveCount(0);

  await page.getByTestId("study-journal").getByRole("button", { name: "Musterweg 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  const order = await inCard(card, "site-order");
  await expect(order.getByRole("button", { name: "Niemiecki" })).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => { window.open = ((url: string) => { (window as unknown as { sent: string }).sent = url; return null; }) as typeof window.open; });
  await order.getByRole("button", { name: "WhatsApp" }).click();
  const sent = decodeURIComponent(await page.evaluate(() => (window as unknown as { sent: string }).sent));
  expect(sent).toContain("Bestellung — Musterweg 5\n- Winkel 16: 4 Stk.\n- PEX-Rohr 16×2: 24,5 m");
  await order.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("zamowienie.png") });
});

test("wycena po angielsku: PDF i lista polskich tekstów", async ({ page }, info) => {
  const list = page.getByTestId("jobs-dialog");
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(list).toBeVisible({ timeout: 1000 });
  }).toPass();
  await list.getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Baker Street 5");
  await page.getByLabel("Klient", { exact: true }).fill("John Smith");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const job = page.getByTestId("site-card").getByTestId("site-job");
  const form = job.getByRole("form", { name: "Nowa pozycja wyceny" });
  for (const [name, price] of [["Montaż instalacji", "1000"], ["Kolano 16", "12,5"]]) {
    await form.getByLabel("Nazwa pozycji").fill(name);
    await form.getByLabel("Cena za jednostkę (zł)").fill(price);
    await form.getByRole("button", { name: "Dodaj" }).click();
  }
  await job.getByTestId("quote-options").click();
  await job.getByRole("button", { name: "Angielski" }).click();
  await expect(job.getByTestId("doc-lang-left")).toContainText("„Montaż instalacji”");
  await expect(job.getByTestId("doc-lang-left")).not.toContainText("Kolano");
  await job.getByTestId("doc-lang").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("wycena.png") });
  const download = page.waitForEvent("download", { timeout: 30000 });
  await job.getByRole("button", { name: /^Wyślij wycenę/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Quote - Baker Street 5.pdf");
  await file.saveAs(info.outputPath("wycena.pdf"));
});

test("wycena w euro: cennik się nie podstawia, kwoty i PDF są w euro, faktury nie ma", async ({ page }, info) => {
  const list = page.getByTestId("jobs-dialog");
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(list).toBeVisible({ timeout: 1000 });
  }).toPass();
  await list.getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Hauptstraße 7");
  await page.getByLabel("Klient", { exact: true }).fill("Max Mustermann");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const job = page.getByTestId("site-card").getByTestId("site-job");
  await job.getByRole("radio", { name: "Euro" }).click();
  await expect(job.getByTestId("job-currency-hint")).toBeVisible();
  const form = job.getByRole("form", { name: "Nowa pozycja wyceny" });
  await form.getByLabel("Nazwa pozycji").fill("Kolano 16");
  await form.getByLabel("Cena za jednostkę (€)").fill("1230,5");
  await form.getByRole("button", { name: "Dodaj" }).click();
  await expect(job.getByTestId("job-total")).toHaveText("1230,50 €");
  await job.getByTestId("job-currency").scrollIntoViewIfNeeded();
  expect((await new AxeBuilder({ page }).include("[data-testid=site-job]").analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("euro.png") });

  await job.getByTestId("quote-options").click();
  await job.getByRole("button", { name: "Niemiecki" }).click();
  const download = page.waitForEvent("download", { timeout: 30000 });
  await job.getByRole("button", { name: /^Wyślij wycenę/ }).click();
  await (await download).saveAs(info.outputPath("euro.pdf"));

  await job.getByRole("button", { name: "Zrobione", exact: true }).click();
  await expect(job.getByTestId("job-done")).toBeVisible();
  await expect(job.getByTestId("job-invoice")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openJournalTool(page, "jobs-open");
  await expect(list.getByTestId("jobs-unpaid")).toContainText("1230,50 €");
  await page.screenshot({ path: info.outputPath("zlecenia.png") });
});
