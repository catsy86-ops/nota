import { test, expect, type Page } from "@playwright/test";
import { inCard } from "./helpers";

// Punkty w pomieszczeniach (H2.1, H2.2): szablon łazienki, kratki stanu, wysokość, nowy punkt,
// usunięcie z „Cofnij”, licznik w karcie i zapis po odświeżeniu; układ bez przewijania w bok.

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

async function openCard(page: Page) {
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();
  return page.getByTestId("site-card");
}

test("łazienka z szablonu, kratki stanu, wysokość, nowy punkt i licznik @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await openCard(page);
  const panel = (await inCard(card, "site-points"));
  await panel.getByRole("button", { name: /^\+ Łazienka/ }).click();
  await expect(panel.getByTestId("site-point")).toHaveCount(4);
  await expect(panel.getByLabel("Umywalka: wysokość w cm")).toHaveValue("58");
  await expect(panel.getByLabel("WC (stelaż): wysokość w cm")).toHaveValue("130");

  // Kratka „próba” zaznacza też „podejście”; „Cofnij” wraca do stanu sprzed.
  await panel.getByRole("checkbox", { name: "Umywalka: próba" }).click();
  await expect(panel.getByRole("checkbox", { name: "Umywalka: podejście" })).toHaveAttribute("aria-checked", "true");
  await expect(panel.getByRole("checkbox", { name: "Umywalka: biały montaż" })).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(panel.getByRole("checkbox", { name: "Umywalka: podejście" })).toHaveAttribute("aria-checked", "false");

  await panel.getByRole("checkbox", { name: "Prysznic: biały montaż" }).click();
  await expect(panel.getByTestId("site-points-progress")).toHaveText("1/4 gotowe");
  // Liczniki leżą w „Dziś”; „Punkty” prowadzi z powrotem do panelu.
  await card.getByRole("tab", { name: "Dziś" }).click();
  await card.getByTestId("site-tally").getByRole("button", { name: "Punkty: 1 z 4 gotowe" }).click();
  await expect(card.getByRole("tab", { name: "Punkty" })).toHaveAttribute("data-state", "active");

  const height = panel.getByLabel("Umywalka: wysokość w cm");
  await height.fill("60");
  await height.blur();
  await panel.getByLabel("Dodaj punkt: Łazienka").selectOption("odplyw-liniowy");
  await expect(panel.getByTestId("site-point")).toHaveCount(5);

  await expect(page.getByText("Zapisano", { exact: true })).toBeVisible();
  await page.reload();
  const again = await openCard(page);
  const p2 = (await inCard(again, "site-points"));
  await expect(p2.getByTestId("site-point")).toHaveCount(5);
  await expect(p2.getByLabel("Umywalka: wysokość w cm")).toHaveValue("60");
  await expect(p2.getByRole("checkbox", { name: "Prysznic: biały montaż" })).toHaveAttribute("aria-checked", "true");
});

test("usunięcie pomieszczenia z „Cofnij”; własna nazwa; 320 px bez przewijania w bok @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const card = await openCard(page);
  const panel = (await inCard(card, "site-points"));
  await panel.getByLabel("Nazwa pomieszczenia").fill("Kotłownia");
  await panel.getByRole("button", { name: "Dodaj", exact: true }).click();
  await expect(panel.getByText("Brak punktów — dodaj pierwszy poniżej.")).toBeVisible();
  await panel.getByLabel("Dodaj punkt: Kotłownia").selectOption("kociol");
  await panel.getByRole("button", { name: /^\+ Kuchnia/ }).click();
  await expect(panel.getByTestId("site-room")).toHaveCount(2);

  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(wide, "przewijanie w bok przy 320 px").toBe(false);

  await panel.getByRole("button", { name: "Opcje pomieszczenia: Kotłownia" }).click();
  await page.getByRole("menuitem", { name: "Usuń pomieszczenie" }).click();
  await expect(panel.getByTestId("site-room")).toHaveCount(1);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(panel.getByTestId("site-room")).toHaveCount(2);
  await expect(panel.getByTestId("site-point")).toHaveCount(3);
});

test("zmiana nazwy pomieszczenia: Enter zapisuje, Esc anuluje, nazwa zostaje po odświeżeniu (H2.2) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await openCard(page);
  const panel = (await inCard(card, "site-points"));
  await panel.getByRole("button", { name: /^\+ Łazienka/ }).click();

  await panel.getByRole("button", { name: "Opcje pomieszczenia: Łazienka" }).click();
  await page.getByRole("menuitem", { name: "Zmień nazwę" }).click();
  const field = panel.getByLabel("Nowa nazwa: Łazienka");
  await field.fill("Łazienka piętro");
  await field.press("Enter");
  await expect(panel.getByRole("button", { name: "Opcje pomieszczenia: Łazienka piętro" })).toBeVisible();

  await panel.getByRole("button", { name: "Opcje pomieszczenia: Łazienka piętro" }).click();
  await page.getByRole("menuitem", { name: "Zmień nazwę" }).click();
  await panel.getByLabel("Nowa nazwa: Łazienka piętro").fill("Coś innego");
  await panel.getByLabel("Nowa nazwa: Łazienka piętro").press("Escape");
  await expect(card).toBeVisible();
  await expect(panel.getByRole("button", { name: "Opcje pomieszczenia: Łazienka piętro" })).toBeVisible();

  await page.reload();
  const again = await openCard(page);
  await expect((await inCard(again, "site-points")).getByRole("button", { name: "Opcje pomieszczenia: Łazienka piętro" })).toBeVisible();
});

test("materiał na start z punktów: szacunek z zestawów i „Dodaj do braków” (H2.5) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await openCard(page);
  const panel = (await inCard(card, "site-points"));
  await panel.getByRole("button", { name: /^\+ Łazienka/ }).click();
  const est = panel.getByTestId("points-estimate");
  await expect(est).toContainText("2 z 4 punktów bez podejścia");
  await est.locator("summary").click();
  await expect(est.getByTestId("points-estimate-items")).toContainText("Kolano naścienne 16");
  await expect(est).toContainText("Bez zestawu: Prysznic ×1, Pralka ×1");
  await est.getByRole("button", { name: "Dodaj do braków" }).click();
  const shortages = (await inCard(card, "site-shortages"));
  // Wiersz listy, nie pigułka z katalogu („+1: Kolano naścienne 16”), która stoi tam zawsze (B2.8).
  const row = shortages.getByRole("listitem").filter({ hasText: "Kolano naścienne 16" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("3 szt.");
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(row).toHaveCount(0);
});

// Jednopikselowy PNG — wystarczy, żeby `prepareImage` zapisał zdjęcie.
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test("zdjęcie punktu: wpis z podpisem i miniatura przy punkcie (H2.3) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await openCard(page);
  const panel = (await inCard(card, "site-points"));
  await panel.getByRole("button", { name: /^\+ Łazienka/ }).click();

  const chooser = page.waitForEvent("filechooser");
  await panel.getByRole("button", { name: "Zdjęcie punktu: Umywalka" }).click();
  await (await chooser).setFiles({ name: "umywalka.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") });
  await expect(page.getByText("Zdjęcie punktu: Łazienka · Umywalka · 58 cm")).toBeVisible();
  await expect(panel.getByRole("img", { name: "Ostatnie zdjęcie: Umywalka" })).toBeVisible();
  await expect(panel.getByRole("img", { name: "Ostatnie zdjęcie: Prysznic" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("study-journal").getByText("Punkt: Łazienka · Umywalka · 58 cm")).toBeVisible();
});
