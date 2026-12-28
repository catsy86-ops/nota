import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { whenSaved, openJournalTool, waitForSaved } from "./helpers";

// KSeF Etap 1 (ADR-6): wystawianie faktury z wyceny zlecenia własnego, pobranie XML FA(3), niezmienność i numeracja.

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 2, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [{ id: "a", at: new Date(2026, 10, 1, 9).getTime(), kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
});

async function jobWithItem(page: Page, price = "123") {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(page.getByTestId("jobs-dialog")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByTestId("jobs-dialog").getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Kowalski kran");
  await page.getByLabel("Klient", { exact: true }).fill("Jan Kowalski");
  await page.getByLabel("Adres", { exact: true }).fill("Polna 3, Kraków");
  await page.getByLabel("Co zrobić").fill("Wymiana baterii");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const card = page.getByTestId("site-card");
  const form = card.getByRole("form", { name: "Nowa pozycja wyceny" });
  await form.getByRole("button", { name: "Robocizna" }).click();
  await form.getByLabel("Nazwa pozycji").fill("Wymiana baterii");
  await form.getByLabel("Cena za jednostkę (zł)").fill(price);
  await form.getByRole("button", { name: "Dodaj" }).click();
  await card.getByTestId("site-job").getByRole("group", { name: "Status zlecenia" }).getByRole("button", { name: "Zrobione" }).click();
  return card;
}

test("faktura z wyceny: dane sprzedawcy, numer z serii, XML do pobrania, druga faktura ma kolejny numer", async ({ page }) => {
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("invoice-line")).toHaveCount(1);
  await expect(dialog.getByTestId("invoice-gross")).toContainText("123");

  // Bez danych sprzedawcy faktura nie powstaje i mówi, czego brakuje.
  await dialog.getByTestId("invoice-issue").click();
  await expect(dialog.getByTestId("invoice-problems")).toContainText("NIP sprzedawcy");
  const axe = await new AxeBuilder({ page }).include("[data-testid='invoice-dialog']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Jan Kowalski Hydraulik");
  await dialog.getByLabel("NIP sprzedawcy").fill("526-025-02-74");
  await dialog.getByLabel("Adres sprzedawcy").fill("ul. Lipowa 5");
  await dialog.getByLabel("Kod i miejscowość sprzedawcy").fill("30-001 Kraków");
  await dialog.getByTestId("invoice-issue").click();

  // 2.2: przelew bez konta — pytanie przed wystawieniem, a powrót stawia kursor w pustym polu.
  const gaps = page.getByTestId("invoice-gaps");
  await expect(gaps).toContainText("bez numeru konta");
  await gaps.getByRole("button", { name: "Wróć i uzupełnij" }).click();
  await expect(dialog.getByLabel("Numer konta do przelewu")).toBeFocused();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(0);
  await dialog.getByTestId("invoice-issue").click();
  await gaps.getByRole("button", { name: "Wystaw mimo to" }).click();

  await expect(dialog.getByTestId("invoice-item")).toHaveCount(1);
  await expect(dialog.getByTestId("invoice-item").first()).toContainText("FV/A/2026/001");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Pobierz XML faktury FV/A/2026/001" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("FV-A-2026-001.xml");
  const xml = readFileSync((await download.path())!, "utf8");
  expect(xml).toContain('<Faktura xmlns="http://crd.gov.pl/wzor/2025/06/25/13775/">');
  expect(xml).toContain("<P_2>FV/A/2026/001</P_2>");
  expect(xml).toContain("<NIP>5260250274</NIP>");
  expect(xml).toContain("<P_15>123.00</P_15>");
  expect(xml).toContain("<BrakID>1</BrakID>");

  const [pdf] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Pobierz PDF faktury FV/A/2026/001" }).click(),
  ]);
  expect(pdf.suggestedFilename()).toMatch(/^Faktura - .*\.pdf$/);
  expect(readFileSync((await pdf.path())!).subarray(0, 5).toString("latin1")).toBe("%PDF-");

  await dialog.getByRole("button", { name: "Sprawdź" }).click();
  await expect(dialog.getByTestId("invoice-item").first()).toContainText("skrót zgodny");

  // Zlecenie ma już fakturę: drugie stuknięcie najpierw pyta (P4 audytu 2026-12-23).
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  await dialog.getByTestId("invoice-issue").click();
  await page.getByRole("button", { name: "Nie wystawiaj" }).click();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(1);
  await dialog.getByTestId("invoice-issue").click();
  await page.getByRole("button", { name: "Wystaw drugą fakturę" }).click();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(2);
  await expect(dialog.getByTestId("invoice-list")).toContainText("FV/A/2026/002");

  // Po odświeżeniu faktury zostają (Yjs), a dane sprzedawcy są zapamiętane.
  await waitForSaved(page);
  await page.reload();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await openJournalTool(page, "jobs-open");
  await page.getByTestId("jobs-dialog").getByRole("button", { name: /Kowalski kran/ }).click();
  await page.getByTestId("site-card").getByTestId("job-invoice").click();
  const again = page.getByTestId("invoice-dialog");
  await expect(again.getByTestId("invoice-item")).toHaveCount(2);
  await expect(again.getByLabel("NIP sprzedawcy")).toHaveValue("5260250274");
});

test("przycisk faktury jest tylko przy zleceniu zrobionym albo zapłaconym", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(page.getByTestId("jobs-dialog")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByTestId("jobs-dialog").getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Nowak wc");
  await page.getByLabel("Klient", { exact: true }).fill("Anna Nowak");
  await page.getByLabel("Adres", { exact: true }).fill("Polna 2");
  await page.getByLabel("Co zrobić").fill("WC");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const card = page.getByTestId("site-card");
  await expect(card.getByTestId("job-invoice")).toHaveCount(0);
});

test("zwolniony z VAT: faktura „zw” bez wyboru stawek, z podstawą zwolnienia w XML i korektą @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByRole("button", { name: "Zwolniony z VAT" }).click();
  await expect(dialog.getByLabel(/^Stawka VAT/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Ceny brutto" })).toHaveCount(0);
  await expect(dialog.getByTestId("invoice-gross")).toContainText("123");
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Jan Kowalski Hydraulik");
  await dialog.getByLabel("NIP sprzedawcy").fill("5265877635");
  await dialog.getByLabel("Adres sprzedawcy").fill("ul. Lipowa 5, 30-001 Kraków");
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  const basis = dialog.getByLabel("Podstawa zwolnienia z VAT");
  await expect(basis).toHaveValue("art. 113 ust. 1 ustawy o VAT");
  await basis.fill("");
  await dialog.getByTestId("invoice-issue").click();
  await expect(basis).toBeFocused();
  await basis.fill("art. 113 ust. 9 ustawy o VAT");
  const axe = await new AxeBuilder({ page }).include("[data-testid='invoice-dialog']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await dialog.getByTestId("invoice-issue").click();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(1);
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: /^Pobierz XML/ }).first().click()]);
  const xml = readFileSync((await file.path())!, "utf8");
  expect(xml).toContain("<P_13_7>123.00</P_13_7><P_15>123.00</P_15>");
  expect(xml).toContain("<P_19A>art. 113 ust. 9 ustawy o VAT</P_19A>");
  expect(xml).not.toContain("<P_14_");

  await dialog.getByRole("button", { name: /Koryguj/ }).first().click();
  const corr = page.getByTestId("correction-dialog");
  await expect(corr.getByLabel(/^Stawka VAT/)).toHaveCount(0);
  await corr.getByLabel("Cena pozycji 1").fill("100");
  await corr.getByLabel("Przyczyna korekty").fill("Rabat");
  await corr.getByTestId("correction-issue").click();
  await expect(dialog.getByTestId("invoice-list")).toContainText("FK/A/2026/001");
});

test("duża faktura dla firmy: pytanie o podzieloną płatność i dopisek w XML (2.8) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await jobWithItem(page, "20000");
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Jan Kowalski Hydraulik");
  await dialog.getByLabel("NIP sprzedawcy").fill("5265877635");
  await dialog.getByLabel("Adres sprzedawcy").fill("ul. Lipowa 5, 30-001 Kraków");
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  // Osoba prywatna: bez pytania. Po wpisaniu NIP-u firmy pole się pojawia.
  await expect(dialog.getByTestId("invoice-split")).toHaveCount(0);
  await dialog.getByLabel("NIP nabywcy").fill("5260250274");
  const split = dialog.getByRole("checkbox", { name: "Mechanizm podzielonej płatności" });
  await expect(split).not.toBeChecked();
  const axe = await new AxeBuilder({ page }).include("[data-testid='invoice-dialog']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await dialog.getByTestId("invoice-issue").click();
  const gaps = page.getByTestId("invoice-gaps");
  await expect(gaps).toContainText("podzielonej płatności");
  await gaps.getByRole("button", { name: "Wróć i uzupełnij" }).click();
  await expect(split).toBeFocused();
  await split.press("Space");
  await dialog.getByTestId("invoice-issue").click();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(1);
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: /^Pobierz XML/ }).first().click()]);
  expect(readFileSync((await file.path())!, "utf8")).toContain("<P_18A>1</P_18A>");
});

test("firma bez numeru KSeF: pytanie przed PDF (2.3) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Jan Kowalski Hydraulik");
  await dialog.getByLabel("NIP sprzedawcy").fill("5265877635");
  await dialog.getByLabel("Adres sprzedawcy").fill("ul. Lipowa 5, 30-001 Kraków");
  await dialog.getByLabel("NIP nabywcy").fill("5260250274");
  await dialog.getByTestId("invoice-issue").click();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(1);
  await dialog.getByRole("button", { name: /^Pobierz PDF faktury/ }).click();
  const ask = page.getByTestId("invoice-pdf-unsent");
  await expect(ask).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("[data-testid='invoice-pdf-unsent']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  const [pdf] = await Promise.all([page.waitForEvent("download"), ask.getByRole("button", { name: "Zrób PDF mimo to" }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
});

test("stawka VAT osobno dla pozycji zmienia sumy, a zmiana stawki ogólnej je zeruje", async ({ page }) => {
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByLabel("Stawka VAT pozycji 1").selectOption("0");
  await expect(dialog.getByLabel("Stawka VAT pozycji 1")).toHaveValue("0");
  await dialog.getByLabel("Stawka VAT dla wszystkich").selectOption("8");
  await expect(dialog.getByLabel("Stawka VAT pozycji 1")).toHaveValue("8");
});

test("stan faktury: numer KSeF, wpłata częściowa i całość, wspólna lista (A4, KW2, B3) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Jan Kowalski Hydraulik");
  await dialog.getByLabel("NIP sprzedawcy").fill("5265877635");
  await dialog.getByLabel("Adres sprzedawcy").fill("ul. Lipowa 5");
  await dialog.getByLabel("Kod i miejscowość sprzedawcy").fill("30-001 Kraków");
  await dialog.getByLabel("NIP nabywcy").fill("5260250274");
  await dialog.getByTestId("invoice-issue").click();
  const item = dialog.getByTestId("invoice-item");
  await expect(item.getByTestId("invoice-ksef")).toHaveText("KSeF: do wgrania");

  // Zły numer mówi, co jest nie tak; dobry zapisuje się i trafia do korekty.
  await item.getByTestId("invoice-ksef").click();
  const number = item.getByLabel("Numer KSeF z potwierdzenia");
  await number.fill("5265877635-20250826-0100001AF628-AF");
  await item.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(item.getByRole("alert")).toContainText("suma kontrolna");
  await number.fill(" 5265877635-20250826-0100001af629-af ");
  await item.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(item.getByTestId("invoice-ksef")).toHaveText("KSeF: ma numer");
  await item.getByTestId("invoice-correct").click();
  await expect(page.getByLabel("Numer KSeF faktury korygowanej")).toHaveValue("5265877635-20250826-0100001AF629-AF");
  // Krzyżyk, nie Escape: klawisz wysłany tuż po otwarciu trafia jeszcze też w okno pod spodem (Radix zdejmuje jego nasłuch po chwili).
  await page.getByTestId("correction-dialog").getByRole("button", { name: "Zamknij" }).click();

  await item.getByTestId("invoice-pay").click();
  await item.getByLabel("Kwota (zł)").fill("23");
  await item.getByRole("button", { name: "Zapisz wpłatę" }).click();
  await expect(item).toContainText("zostało 100 zł");
  const axe = await new AxeBuilder({ page }).include("[data-testid='invoice-list']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  // Wspólna lista: po odświeżeniu stan zostaje, a puste pole kwoty znaczy „całość”.
  await waitForSaved(page);
  await page.reload();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await openJournalTool(page, "invoices-open");
  const list = page.getByTestId("invoices-dialog");
  await expect(list.getByTestId("invoices-due")).toContainText("100 zł");
  await list.getByRole("button", { name: "Do KSeF (0)" }).click();
  await expect(list).toContainText("są już wgrane");
  await list.getByRole("button", { name: "Niezapłacone (1)" }).click();
  await list.getByTestId("invoice-pay").click();
  await list.getByRole("button", { name: "Zapisz wpłatę" }).click();
  await expect(list).toContainText("Wszystkie faktury są zapłacone");
  await page.getByRole("button", { name: "Zlecenie: Zapłacone" }).click();
  await list.getByRole("button", { name: "Wszystkie (1)" }).click();
  await expect(list.getByTestId("invoice-pay-state")).toHaveText("zapłacona");
});

test("Dziś: „Do wgrania do KSeF” liczy faktury z NIP-em od 1 stycznia 2027 (A5)", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 5, 12, 0).getTime());
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  await dialog.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await dialog.getByLabel("Numer konta do przelewu").fill("61 1090 1014 0000 0712 1981 2874");
  await dialog.getByLabel("Nazwa sprzedawcy").fill("Jan Kowalski Hydraulik");
  await dialog.getByLabel("NIP sprzedawcy").fill("5265877635");
  await dialog.getByLabel("Adres sprzedawcy").fill("ul. Lipowa 5");
  await dialog.getByLabel("Kod i miejscowość sprzedawcy").fill("30-001 Kraków");
  await dialog.getByLabel("NIP nabywcy").fill("5260250274");
  await dialog.getByTestId("invoice-issue").click();
  await expect(dialog.getByTestId("invoice-item")).toHaveCount(1);
  await whenSaved(page);
  await page.goto("/dzis");
  const todo = page.getByTestId("today-ksef-todo");
  await expect(todo).toContainText("Do wgrania do KSeF: 1");
  await todo.getByRole("button", { name: "Pokaż faktury" }).click();
  const list = page.getByTestId("invoices-dialog");
  await list.getByTestId("invoice-ksef").click();
  await list.getByRole("button", { name: "Oznacz jako wgraną" }).click();
  await expect(list).toContainText("są już wgrane");
  await page.keyboard.press("Escape");
  await expect(todo).toHaveCount(0);
});

test("po przywróceniu kopii: pytanie o numer ostatniej faktury i korekty, następne są o jeden wyższe @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded2")) return;
    sessionStorage.setItem("seeded2", "1");
    localStorage.setItem("kaczy.study.issuedNumbers.v1", JSON.stringify({ last: {}, ask: ["FV", "FK"] }));
    localStorage.setItem("kaczy.study.seller.v1", JSON.stringify({ name: "Hydro Jan", nip: "5260250274", address1: "Lipowa 5", address2: "30-001 Kraków", vat: "active" }));
  });
  const card = await jobWithItem(page);
  await card.getByTestId("job-invoice").click();
  const dialog = page.getByTestId("invoice-dialog");
  const last = dialog.getByLabel("Numer ostatniej faktury");
  await dialog.getByTestId("invoice-issue").click();
  await expect(last).toBeFocused();
  await expect(dialog.getByTestId("invoice-problems")).toContainText("ostatniej faktury");
  await last.fill("12");
  const axe = await new AxeBuilder({ page }).include("[data-testid='invoice-dialog']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await dialog.getByTestId("invoice-issue").click();
  await page.getByTestId("invoice-gaps").getByRole("button", { name: "Wystaw mimo to" }).click();
  await expect(dialog.getByTestId("invoice-item").first()).toContainText("FV/A/2026/013");
  await expect(last).toHaveCount(0);

  await dialog.getByRole("button", { name: /Koryguj/ }).first().click();
  const corr = page.getByTestId("correction-dialog");
  await corr.getByLabel("Cena pozycji 1").fill("100");
  await corr.getByLabel("Przyczyna korekty").fill("Rabat");
  await corr.getByTestId("correction-issue").click();
  await expect(corr.getByLabel("Numer ostatniej korekty")).toBeFocused();
  await corr.getByLabel("Numer ostatniej korekty").fill("0");
  await corr.getByTestId("correction-issue").click();
  await expect(dialog.getByTestId("invoice-list")).toContainText("FK/A/2026/001");
});

test("wyłączone „Wystawiam faktury”: bez przycisków i ustawień KSeF, wystawiona faktura zostaje dostępna", async ({ page }) => {
  const card = await jobWithItem(page);
  await expect(card.getByTestId("job-invoice")).toBeVisible();
  const toggle = async () => {
    await waitForSaved(page);
    await page.goto("/?settings=ogolne");
    await page.getByRole("dialog").getByRole("switch", { name: "Wystawiam faktury" }).click();
  };
  const openJob = async () => {
    await page.goto("/praca");
    await page.getByRole("tab", { name: "Dziennik" }).click();
    await openJournalTool(page, "jobs-open");
    await page.getByTestId("jobs-dialog").getByRole("button", { name: /Kowalski kran/ }).click();
    await expect(card.getByTestId("job-done")).toBeVisible();
  };
  await toggle();
  await expect(page.getByRole("heading", { name: "Faktury (KSeF): seria numeracji" })).toHaveCount(0);
  await openJob();
  await expect(card.getByTestId("job-invoice")).toHaveCount(0);
  await expect(card.locator('[data-step="invoice"]')).toHaveCount(0);
  await toggle();
  await openJob();
  await expect(card.getByTestId("job-invoice")).toBeVisible();
});
