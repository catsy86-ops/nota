import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { inCard, openHandover, openSection, undoIn, untilOpaque } from "./helpers";

// Branże w Pracy (plan branż 2026-12-24, B2 i B4): włączenie elektryka w Ustawieniach, jego budowa od założenia po
// protokół i to, czego przy jednej branży nie widać. Budowa elektryka nie pokazuje żadnego hydraulicznego słowa.
test.use({ isMobile: true, hasTouch: true, actionTimeout: 10_000 });

const TRADES = "kaczy.study.trades.v1";
const PLUMBING = /kształt|\brur[aąęy]?\b|podejści|szczelnoś|hydraul|kanaliz|wod-kan|biały montaż|syfon/i;

async function start(page: Page, trades?: { on: string[]; def: string }) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(([key, value]) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (value && !localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [TRADES, trades ? JSON.stringify(trades) : ""] as const);
}

const noPlumbing = async (el: Locator, where: string) => expect((await el.innerText()).match(PLUMBING)?.[0], where).toBeUndefined();

test("ustawienia: włączenie, domyślna, ostatniej nie da się wyłączyć, „Cofnij” @mobile", async ({ page }) => {
  await start(page);
  await page.goto("/?settings=ogolne");
  const plumber = page.getByRole("switch", { name: "Hydraulik" });
  const electrician = page.getByRole("switch", { name: "Elektryk" });
  await expect(plumber).toBeChecked();
  await expect(plumber).toBeDisabled();
  await expect(electrician).not.toBeChecked();
  await expect(page.getByTestId("trade-default")).toHaveCount(0);

  await electrician.click();
  await expect(plumber).toBeEnabled();
  await page.getByTestId("trade-default").selectOption("elektryk");
  await plumber.click();
  await expect(plumber).not.toBeChecked();
  await expect(electrician).toBeDisabled();
  await page.getByRole("button", { name: "Cofnij", exact: true }).click();
  await expect(plumber).toBeChecked();
  await expect(page.getByTestId("trade-default")).toHaveValue("elektryk");
});

test("dzień elektryka: nowa budowa, etap, punkty, osprzęt, raport i protokół bez słów hydraulika @mobile", async ({ page }) => {
  test.setTimeout(90_000);
  // Sam elektryk: przy dwóch branżach słowa hydraulika są tam, gdzie mają być — w wyborze branży i etapach do dołożenia.
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa", { exact: false }).first().fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();

  const card = page.getByTestId("site-card");
  const stage = (await inCard(card, "site-stages")).getByRole("checkbox", { name: /Trasowanie/ });
  await stage.click();
  await expect(stage).toHaveAttribute("aria-checked", "true");

  const points = await inCard(card, "site-points");
  await points.getByRole("group", { name: "Pomieszczenie z szablonu" }).getByRole("button", { name: /Pokój/ }).click();
  await expect(points.getByTestId("site-room")).toHaveCount(1);
  await expect(points.getByTestId("site-point").first()).toContainText(/Gniazdo|Oświetlenie|Włącznik/);
  await expect(card.getByText(/próba|podejście/i)).toHaveCount(0);

  for (const name of ["Dziś", "Materiał", "Punkty", "Pieniądze"] as const) {
    await openSection(card, name);
    await noPlumbing(card, `karta: ${name}`);
  }

  // Protokół odbioru: tytuł branży, bez pustej sekcji prób szczelności.
  const handover = await openHandover(card);
  await noPlumbing(handover, "okno protokołu odbioru");
  await page.keyboard.press("Escape");
  await expect(handover).toHaveCount(0);

  // Wpis z budowy elektryka: osprzęt i przewody zamiast kształtek i rur, bez próby i tematu Nauki.
  await openSection(card, "Dziś");
  await card.getByTestId("site-thumb-bar").getByRole("button", { name: "Wpis tutaj" }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  const pills = sheet.getByRole("group", { name: "Dodaj do wpisu" });
  await expect(pills.getByRole("button", { name: "+ Osprzęt" })).toBeVisible();
  await expect(pills.getByRole("button", { name: "+ Przewody" })).toBeVisible();
  await expect(pills.getByRole("button", { name: "+ Próba" })).toHaveCount(0);
  await noPlumbing(sheet, "arkusz wpisu");
});

test("dwie branże: wybór w nowej budowie, etapy drugiej branży, zmiana w karcie z „Cofnij” @mobile", async ({ page }) => {
  await start(page, { on: ["hydraulik", "elektryk"], def: "hydraulik" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  const choice = dialog.getByRole("group", { name: "Branża" });
  await expect(choice.getByRole("button", { name: "Hydraulik" })).toHaveAttribute("aria-pressed", "true");
  await choice.getByRole("button", { name: "Elektryk" }).click();
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();

  const card = page.getByTestId("site-card");
  await expect(card).toContainText("Elektryk");
  const stages = await inCard(card, "site-stages");
  await expect(stages.getByRole("checkbox")).toHaveCount(8);
  await stages.getByRole("button", { name: /Hydraulik/ }).click();
  await expect(stages.getByRole("checkbox", { name: /Kanalizacja podposadzkowa/ })).toBeVisible();

  await openSection(card, "Papiery");
  const trade = card.getByTestId("site-trade");
  await trade.getByRole("button", { name: "Hydraulik" }).click();
  await expect(trade.getByRole("button", { name: "Hydraulik" })).toHaveAttribute("aria-pressed", "true");
  await undoIn(page, "Branża budowy").click();
  await expect(trade.getByRole("button", { name: "Elektryk" })).toHaveAttribute("aria-pressed", "true");
});

test("pomiary: obwód, wynik, zła liczba, PDF; u hydraulika panelu nie ma @mobile", async ({ page }) => {
  await start(page, { on: ["hydraulik", "elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  const card = page.getByTestId("site-card");
  const panel = await inCard(card, "site-measure");
  await expect(panel.getByTestId("site-measure-notice")).toContainText("nie ocenia");
  await panel.getByLabel("Nazwa nowego obwodu").fill("Gniazda kuchnia");
  await panel.getByRole("button", { name: "Dodaj", exact: true }).click();
  const row = panel.getByTestId("measure-circuit");
  await row.getByRole("button", { expanded: false }).first().click();
  await row.getByLabel(/Pętla zwarcia/).fill("abc");
  await row.getByLabel(/Izolacja/).first().fill(">500");
  await expect(row.getByText("Wpisz liczbę, np. 0,35")).toBeVisible();
  await row.getByLabel(/Pętla zwarcia/).fill("0,42");
  await row.getByLabel("Uwagi").click();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).include('[data-testid="site-measure"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  await row.getByRole("button", { expanded: true }).first().click();
  await expect(row).toContainText(">500 MΩ");
  await expect(row).toContainText("0,42 Ω");
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Zapisz PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/pomiar.*Klonowa 3.*\.pdf$/i);

  // Po zmianie branży wpisane wyniki zostają widoczne; pusty panel u hydraulika się nie pokazuje.
  await openSection(card, "Papiery");
  await card.getByTestId("site-trade").getByRole("button", { name: "Hydraulik" }).click();
  await openSection(card, "Punkty");
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Opcje obwodu: Gniazda kuchnia" }).click();
  await page.getByRole("menuitem", { name: "Usuń obwód" }).click();
  await expect(panel).toHaveCount(0);
});

test("samouczek „Jak przełączać branże”: z Ustawień i z przewodnika po Pracy @mobile", async ({ page }) => {
  await start(page);
  await page.goto("/?settings=ogolne");
  await page.getByTestId("trade-guide-open").click();
  const guide = page.getByTestId("trade-guide");
  for (const title of ["Włącz swoje branże", "Branża nowej budowy", "Zmiana branży budowy", "Dwie branże na jednej budowie"]) {
    await expect(guide.getByRole("heading", { name: title })).toBeVisible();
    await guide.getByRole("button", { name: "Dalej" }).click();
  }
  await expect(guide.getByRole("heading", { name: "Jedna branża, bez pytań" })).toBeVisible();
  await guide.getByRole("button", { name: "Rozumiem" }).click();
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Elektryk" })).toBeVisible();

  await page.goto("/praca");
  await expect(page.getByTestId("study-journal")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("kaczy:guide", { detail: "work" })));
  const work = page.getByTestId("work-guide");
  await work.getByRole("button", { name: /^Karta 5:/ }).click();
  await work.getByRole("button", { name: "Jak przełączać branże" }).click();
  await expect(work).toHaveCount(0);
  await expect(guide.getByRole("heading", { name: "Włącz swoje branże" })).toBeVisible();
});

test("jedna branża: nikt o nią nie pyta, a bez hydraulika nie ma Nauki i wysokości podejść @mobile", async ({ page }) => {
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await expect(page.getByTestId("study-journal")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Budowa" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Nauka" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Wysokości" })).toHaveCount(0);
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("new-site-trade")).toHaveCount(0);
  await noPlumbing(dialog, "okno nowej budowy");
});

for (const theme of ["light", "dark"] as const) {
  test(`dostępność: Branże w Ustawieniach i wybór w nowej budowie (${theme}) @mobile`, async ({ page }) => {
    await start(page, { on: ["hydraulik", "elektryk"], def: "elektryk" });
    await page.addInitScript((t) => localStorage.setItem("kaczy-theme", t), theme);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/?settings=ogolne");
    await page.getByTestId("trade-default").scrollIntoViewIfNeeded();
    // Samo okno: ekran Notatek za nim dopiero się pojawia i axe liczyłby kontrast półprzezroczystego tekstu.
    await untilOpaque(page.getByRole("dialog"));
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    expect((await new AxeBuilder({ page }).withTags(tags).include('[role="dialog"]').analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.goto("/praca");
    await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
    await expect(page.getByTestId("new-site-trade")).toBeVisible();
    await untilOpaque(page.getByRole("dialog"));
    expect((await new AxeBuilder({ page }).withTags(tags).include('[role="dialog"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  });
}
