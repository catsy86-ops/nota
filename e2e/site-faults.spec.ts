import { test, expect } from "@playwright/test";
import { inCard, skipCompanyQuestion } from "./helpers";

// P2.3 Usterki w karcie budowy: odpowiedzialny, termin (z czerwienią po terminie) i zdjęcie po naprawie.
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { id: "p", at: new Date(2026, 9, 14, 9).getTime(), kind: "problem", topic: null, text: "Nieszczelna rewizja w łazience", site: "Lipowa 5", checked: [], images: [] },
      ],
    }));
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("usterka: odpowiedzialny i termin zapisują się, po terminie jest czerwony, zdjęcie po naprawie się liczy", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  const faults = (await inCard(card, "site-faults"));
  await expect(faults).toContainText("Nieszczelna rewizja w łazience");
  await expect(faults).toContainText("bez terminu");

  await faults.getByLabel("Odpowiedzialny").fill("Marek");
  await faults.getByLabel("Odpowiedzialny").blur();
  await faults.getByLabel("Termin").fill("2026-10-20");
  await expect(faults).toContainText("termin za 6 dni");

  // Po terminie: status pokazuje dni po terminie.
  await faults.getByLabel("Termin").fill("2026-10-10");
  await expect(faults).toContainText("po terminie 4 dni");

  await faults.locator('input[type="file"]').setInputFiles({ name: "po.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") });
  await expect(faults.getByRole("list", { name: "Zdjęcia po naprawie" }).getByRole("listitem")).toHaveCount(1);

  // Przeładowanie przed końcem zapisu do IndexedDB gubi ostatnią zmianę (przerwana transakcja), więc czekamy jak użytkownik.
  await expect(page.getByText("Zapisano", { exact: true })).toBeVisible();
  // Po przeładowaniu dane zostają.
  await page.reload();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const again = (await inCard(page, "site-faults"));
  await expect(again.getByLabel("Odpowiedzialny")).toHaveValue("Marek");
  await expect(again.getByRole("list", { name: "Zdjęcia po naprawie" }).getByRole("listitem")).toHaveCount(1);

  // B1: zamknięcie w panelu, zwinięta lista naprawionych i powrót do otwartych.
  await again.getByRole("button", { name: "Naprawione: Nieszczelna rewizja w łazience" }).click();
  await expect(again).toContainText("Usterki (0)");
  await again.getByRole("button", { name: "Naprawione (1)" }).click();
  await expect(again).toContainText("naprawiona 14.10.2026");
  await again.getByRole("button", { name: "Powiększ zdjęcie 1 z 1 (po)" }).click();
  await expect(page.getByRole("dialog", { name: "Zdjęcie usterki" })).toBeVisible();
  await page.keyboard.press("Escape");
  await again.getByRole("button", { name: "Otwórz ponownie: Nieszczelna rewizja w łazience" }).click();
  await expect(again).toContainText("Usterki (1)");
});

test("usterka z Budowy: aparat, opis z dymku, stany naprawy i lista PDF (PR1–PR3) @mobile", async ({ page }) => {
  await skipCompanyQuestion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Budowa" }).click();
  await expect(page.getByTestId("site-home-faults")).toHaveText("1 usterka");
  await page.getByTestId("site-home-fault-input").setInputFiles({ name: "u.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") });
  await expect(page.getByText("Dodano usterkę: Lipowa 5")).toBeVisible();
  await expect(page.getByTestId("site-home-faults")).toHaveText("2 usterki");

  // „Opisz” otwiera kartę na usterkach; opis dopisuje się w polu zamiast tytułu.
  await page.getByRole("button", { name: "Opisz", exact: true }).click();
  const faults = page.getByTestId("site-faults");
  await expect(faults).toContainText("Usterki (2)");
  await faults.getByLabel("Opis usterki").fill("Odpadła płytka");
  await faults.getByLabel("Opis usterki").press("Enter");
  const state = faults.getByRole("group", { name: "Stan usterki: Odpadła płytka" });
  await state.getByRole("button", { name: "Do sprawdzenia" }).click();
  await expect(state.getByRole("button", { name: "Do sprawdzenia" })).toHaveAttribute("aria-pressed", "true");
  await expect(faults).toContainText("do sprawdzenia od 14.10.2026");
  expect(await faults.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  const [pdf] = await Promise.all([page.waitForEvent("download"), faults.getByTestId("site-faults-pdf").click()]);
  // WebKit zamienia spacje w nazwie na „_”.
  expect(pdf.suggestedFilename().replace(/_/g, " ")).toBe("Usterki - Lipowa 5.pdf");
});
