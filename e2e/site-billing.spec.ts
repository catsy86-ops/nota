import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { inCard, openSection } from "./helpers";

// Sposób rozliczenia budowy (H3.1): godziny, od punktu (domyślna i na typ punktu), ryczałt za całość
// i za etapy; linia w nagłówku panelu, zapis po odświeżeniu, zła kwota wraca; 320 px bez przewijania w bok.

test.use({ isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 22, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: new Date(2026, 9, 21, 9).getTime(), kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
});

async function openBilling(page: Page) {
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();
  const card = page.getByTestId("site-card");
  const panel = (await inCard(card, "site-billing"));
  await panel.getByRole("button", { name: /^Rozliczenie/ }).click();
  return { card, panel };
}

async function amount(panel: ReturnType<Page["getByTestId"]>, label: string, value: string) {
  const input = panel.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press("Enter");
}

test("od punktu z wyższą stawką WC i ryczałt za etapy; zapis po odświeżeniu @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, panel } = await openBilling(page);
  await expect(panel.getByRole("button", { name: "Godziny", exact: true })).toHaveAttribute("aria-pressed", "true");
  await (await inCard(card, "site-points")).getByRole("button", { name: /^\+ Łazienka/ }).click();
  await openSection(card, "Pieniądze");

  await panel.getByRole("button", { name: "Od punktu", exact: true }).click();
  await amount(panel, "Za punkt (domyślnie) (zł)", "150");
  await expect(panel.getByLabel("WC (stelaż) ×1 (zł)")).toHaveAttribute("placeholder", "150");
  await amount(panel, "WC (stelaż) ×1 (zł)", "250");

  await panel.getByRole("button", { name: "Godziny", exact: true }).click();
  await panel.getByRole("button", { name: "Ryczałt", exact: true }).click();
  await amount(panel, "Rozprowadzenie wody (zł)", "2 000");
  await amount(panel, "Próba szczelności (zł)", "1500,5");
  await expect(panel.getByTestId("billing-stages-total")).toHaveText("Etapy razem: 3500,50 zł");
  await expect(panel.getByTestId("site-billing-summary")).toHaveText("Od punktu 150 zł · Ryczałt 3500,50 zł");

  // Zła kwota wraca do poprzedniej i mówi, co wpisać.
  await amount(panel, "Za punkt (domyślnie) (zł)", "sto");
  await expect(page.getByText("Za punkt (domyślnie): wpisz kwotę, np. 150 albo 1250,50")).toBeVisible();
  await expect(panel.getByLabel("Za punkt (domyślnie) (zł)")).toHaveValue("150");

  await page.reload();
  const again = await openBilling(page);
  await expect(again.panel.getByTestId("site-billing-summary")).toHaveText("Od punktu 150 zł · Ryczałt 3500,50 zł");
  await expect(again.panel.getByLabel("WC (stelaż) ×1 (zł)")).toHaveValue("250");
  await expect(again.panel.getByLabel("Rozprowadzenie wody (zł)")).toHaveValue("2000");
  await expect(again.panel.getByRole("button", { name: "Godziny", exact: true })).toHaveAttribute("aria-pressed", "false");
});

test("stawka godzinowa z panelu rozliczenia; 320 px bez przewijania w bok @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const { panel } = await openBilling(page);
  await amount(panel, "Stawka godzinowa (zł/h)", "45");
  await expect(panel.getByTestId("site-billing-summary")).toHaveText("Godziny 45 zł/h");
  await panel.getByRole("button", { name: "Od punktu", exact: true }).click();
  await panel.getByRole("button", { name: "Ryczałt", exact: true }).click();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(wide, "przewijanie w bok przy 320 px").toBe(false);
});

test("należności (H3.2): ryczałt i odhaczony etap, zaliczka, zostało, cofnięcie usunięcia, tekst @mobile", async ({ page, context, browserName }) => {
  // WebKit w Playwright nie zna uprawnień do schowka — tam sprawdzamy tylko komunikat „Skopiowano”.
  const clip = browserName === "chromium";
  if (clip) await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, panel } = await openBilling(page);
  const dues = panel.getByTestId("billing-dues");
  await expect(dues.getByText("Nic jeszcze nie naliczone")).toBeVisible();

  await panel.getByRole("button", { name: "Ryczałt", exact: true }).click();
  await amount(panel, "Za całą budowę (zł)", "8000");
  await amount(panel, "Rozprowadzenie wody (zł)", "1500");
  await expect(dues.getByTestId("billing-accrued")).toHaveText("8000 zł");
  await (await inCard(card, "site-stages")).getByRole("checkbox", { name: /Rozprowadzenie wody/ }).click();
  await openSection(card, "Pieniądze");
  await expect(dues.getByTestId("billing-accrued")).toHaveText("9500 zł");

  await dues.getByRole("button", { name: "Wpłata (zaliczka)" }).click();
  await dues.getByLabel("Kwota wpłaty (zł)").fill("3 000");
  await dues.getByLabel("Notatka do wpłaty").fill("zaliczka gotówką");
  await dues.getByRole("button", { name: "Zapisz wpłatę" }).click();
  await expect(dues.getByTestId("billing-due")).toHaveText(/Zostało do zapłaty\s*6500 zł/);

  await dues.getByRole("button", { name: "Usuń wpłatę 3000 zł z 22.10.2026" }).click();
  await expect(dues.getByTestId("billing-due")).toHaveText(/9500 zł/);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(dues.getByTestId("billing-due")).toHaveText(/6500 zł/);

  // Bez Web Share tekst idzie do schowka.
  await page.evaluate(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); });
  await dues.getByRole("button", { name: "Tekst" }).click();
  await expect(page.getByText("Skopiowano — wklej szefowi na WhatsAppie")).toBeVisible();
  if (clip) {
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("*Zostało do zapłaty: 6500 zł*");
    expect(text).toContain("• 22.10.2026: 3000 zł (zaliczka gotówką)");
  }

  await page.reload();
  const again = await openBilling(page);
  await expect(again.panel.getByTestId("billing-due")).toHaveText(/6500 zł/);
});

test("miesiąc razem (H3.3): gotowy punkt ze stawką widać w podsumowaniu Grafiku jako „Z budów” @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, panel } = await openBilling(page);
  await (await inCard(card, "site-points")).getByRole("button", { name: /^\+ Łazienka/ }).click();
  await openSection(card, "Pieniądze");
  await panel.getByRole("button", { name: "Od punktu", exact: true }).click();
  await amount(panel, "Za punkt (domyślnie) (zł)", "150");
  await amount(panel, "WC (stelaż) ×1 (zł)", "250");
  const points = (await inCard(card, "site-points"));
  await points.getByRole("checkbox", { name: "Umywalka: biały montaż" }).click();
  await points.getByRole("checkbox", { name: "WC (stelaż): biały montaż" }).click();
  await expect(panel.getByTestId("billing-accrued")).toHaveText("400 zł");

  // B4.5: wpłata z tego miesiąca pojawia się w zestawieniu (osobno od zarobku, bez „salda miesiąca”).
  await openSection(card, "Pieniądze");
  const dues = panel.getByTestId("billing-dues");
  await dues.getByRole("button", { name: "Wpłata (zaliczka)" }).click();
  await dues.getByLabel("Kwota wpłaty (zł)").fill("150");
  await dues.getByRole("button", { name: "Zapisz wpłatę" }).click();
  // Przejście na Grafik dopiero po zapisanej wpłacie — inaczej przeładowanie wyprzedza zapis i wpłaty nie ma w zestawieniu.
  await expect(dues.getByRole("button", { name: "Usuń wpłatę 150 zł z 22.10.2026" })).toBeVisible();
  // `goto` przeładowuje stronę — dokument musi być już zapisany w IndexedDB (status „Zapisano”), jak w `reloadWhenSaved`.
  await expect(page.getByText("Zapisano", { exact: true })).toBeVisible();

  await page.goto("/grafik");
  // Na telefonie „Miesiąc w liczbach” jest zwinięty (plan wyglądu, Faza 8) — najpierw rozwinięcie.
  // Jednorazowy dymek podpowiedzi Grafiku zasłania podsumowanie — najpierw „Rozumiem”.
  const tip = page.getByRole("button", { name: "Rozumiem" });
  // Pojawia się z opóźnieniem; bez dymka (już widziany) — po prostu dalej.
  await tip.click({ timeout: 5_000 }).catch(() => undefined);
  await page.getByRole("region", { name: "Podsumowanie miesiąca" }).locator("summary").first().click();
  const line = page.getByTestId("site-month-earnings");
  await expect(line.getByTestId("site-month-total")).toHaveText("400 zł");
  await line.locator("summary").click();
  await expect(line).toContainText("Lipowa 5 2 punkty");
  await expect(line.getByTestId("site-month-grand")).toHaveText("400 zł");
  await expect(line.getByTestId("month-paid-total")).toHaveText("150 zł");
  await expect(line.getByTestId("month-payments")).toContainText("22.10.2026 Lipowa 5");

  const download = page.waitForEvent("download");
  await line.getByTestId("month-csv").click();
  const dl = await download;
  // Linux w CI zamienia spacje w nazwie pobrania na „_” — porównujemy bez tej różnicy.
  expect(dl.suggestedFilename().replace(/_/g, " ")).toBe("Zestawienie 2026-10.csv");
  const csv = (await readFile(await dl.path())).toString("utf8").replace("\uFEFF", "").trim().split("\r\n");
  expect(csv).toContain("Zarobek;Lipowa 5 — punkty;2;400,00");
  expect(csv).toContain("Wpłata;Lipowa 5 (2026-10-22);1;150,00");
  expect(csv.at(-1)).toBe("Razem;Wpłacone w miesiącu;;150,00");
});

test("archiwizacja nierozliczonej budowy pokazuje kwotę, która zniknie z Należności (B2)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, panel } = await openBilling(page);
  await panel.getByRole("button", { name: "Ryczałt", exact: true }).click();
  await amount(panel, "Za całą budowę (zł)", "1200");
  await openSection(card, "Papiery");
  await card.getByRole("button", { name: "Do archiwum" }).click();
  await expect(page.getByRole("alertdialog").getByTestId("archive-due")).toContainText("Nierozliczone: 1200 zł");
});

test("faktura z rozliczenia: wpłata przy fakturze pomniejsza rozliczenie, kwota liczy się raz (KW1) @mobile", async ({ page }) => {
  const { panel } = await openBilling(page);
  await panel.getByRole("button", { name: "Ryczałt" }).click();
  await panel.getByLabel("Za całą budowę (zł)").fill("1000");
  await panel.getByLabel("Za całą budowę (zł)").blur();
  await panel.getByRole("button", { name: /^Faktura na 1\s?000/ }).click();

  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  await dialog.getByLabel("Nazwa nabywcy").fill("Jan Nowak");
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Hydro Jan");
  await dialog.getByLabel("NIP sprzedawcy").fill("5265877635");
  await dialog.getByLabel("Adres sprzedawcy", { exact: true }).fill("Prosta 1");
  await dialog.getByLabel("Kod i miejscowość sprzedawcy").fill("00-001 Warszawa");
  await dialog.getByLabel("Adres nabywcy", { exact: true }).fill("Lipowa 5");
  await dialog.getByLabel("Kod i miejscowość nabywcy").fill("00-002 Warszawa");
  await expect(dialog.getByTestId("invoice-line")).toHaveCount(1);
  await dialog.getByTestId("invoice-issue").click();
  await expect(dialog.getByTestId("invoice-list").getByRole("listitem")).toHaveCount(1);
  await expect(dialog.getByTestId("invoice-line")).toHaveCount(0);

  await dialog.getByRole("button", { name: /^Wpłat/ }).click();
  await dialog.getByLabel("Kwota (zł)").fill("400");
  await dialog.getByRole("button", { name: "Zapisz wpłatę" }).click();
  await page.keyboard.press("Escape");
  await expect(panel.getByTestId("billing-due")).toContainText(/600/);
  await expect(panel.getByRole("list", { name: "Wpłaty" })).toContainText("faktura FV/");
  await expect(panel.getByRole("button", { name: "Faktury tej budowy" })).toBeVisible();
});
