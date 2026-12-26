import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Notatka głosowa: sztuczny mikrofon Chromium nagrywa ton; plik trafia do załączników z odtwarzaczem.
test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("nagranie notatki głosowej w nowej notatce: pasek z czasem, Zatrzymaj, załącznik z odtwarzaczem", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "sztuczny mikrofon tylko w Chromium");
  await page.goto("/");
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill("Pomiar z łazienki");

  await page.getByRole("button", { name: "Nagraj notatkę głosową" }).click();
  const bar = page.getByTestId("voice-recording");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("/ 3:00");
  await page.waitForTimeout(1500); // czas: nagranie musi trwać
  await bar.getByRole("button", { name: "Zatrzymaj" }).click();

  await expect(bar).toHaveCount(0);
  const row = page.getByTestId("attachment-row").filter({ hasText: /Nagranie \d{4}-\d{2}-\d{2} \d{2}-\d{2}\.(webm|m4a)/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Nagranie ·");
  await expect(row.getByTestId("attachment-audio")).toBeVisible();
  // Sam widoczny odtwarzacz nie wystarcza: CSP bez `media-src blob:` blokowała dźwięk (2026-12-26).
  await row.getByTestId("attachment-audio").evaluate((a: HTMLAudioElement) => a.play());

  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.locator("[data-note-id-wrap]", { hasText: "Pomiar z łazienki" }).getByTestId("attachments-badge")).toHaveText("1");
});

test("1.5: nagranie przerwane przeładowaniem czeka po starcie; Zachowaj robi z niego notatkę, a propozycja znika", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "sztuczny mikrofon tylko w Chromium");
  await page.goto("/");
  await page.getByText("Zapisz notatkę...").click();
  await page.getByRole("button", { name: "Nagraj notatkę głosową" }).click();
  await expect(page.getByTestId("voice-recording")).toBeVisible();
  await page.waitForTimeout(3500); // czas: nagranie musi trwać, fragmenty są co sekundę
  // Ubicie aplikacji: strona znika bez „Zatrzymaj”.
  const killed = await page.context().newPage();
  await page.close({ runBeforeUnload: false });
  await killed.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await killed.setViewportSize({ width: 390, height: 844 });
  await killed.goto("/");
  await expect(killed.getByText("Znaleziono przerwane nagranie")).toBeVisible();
  await killed.getByRole("button", { name: "Pokaż", exact: true }).click();
  const dialog = killed.getByTestId("voice-recovery");
  const audio = dialog.getByTestId("attachment-audio");
  await expect(audio).toBeVisible();
  // Plik urwany w połowie nagrania da się odtworzyć.
  await audio.evaluate((a: HTMLAudioElement) => a.play());
  const axe = await new AxeBuilder({ page: killed }).include("[data-testid='voice-recovery']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole("button", { name: /^Zachowaj nagranie/ }).click();
  await expect(killed.getByText("Nagranie jest w nowej notatce")).toBeVisible();
  await expect(killed.locator("[data-note-id-wrap]", { hasText: "Nagranie " }).getByTestId("attachments-badge")).toHaveText("1");
  await killed.reload();
  await expect(killed.locator("[data-note-id-wrap]", { hasText: "Nagranie " })).toBeVisible();
  await expect(killed.getByText("Znaleziono przerwane nagranie")).toHaveCount(0);
});
