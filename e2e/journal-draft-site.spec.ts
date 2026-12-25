import { expect, test, type Page } from "@playwright/test";

// Kroki 1.3 i 1.6: szkic zostaje na swojej budowie, a zapis czeka na ostatnie zdanie dyktowania.

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.dictation.consent", "1");
    // Rozpoznane zdanie przychodzi dopiero po zatrzymaniu, jak w prawdziwej usłudze.
    class LateRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {}
      stop() {
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "zawór do wymiany" } }] });
          this.onend?.();
        }, 300);
      }
      abort() {}
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = LateRecognition;
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const entry = (id: string, h: number, site: string, text: string) => ({ id, at: new Date(2026, 9, 13, h).getTime(), kind: "ok", topic: null, text, site, checked: [], images: [] });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [entry("a", 8, "Lipowa 5", "Stary wpis"), entry("b", 9, "Polna 2", "Drugi wpis")] }));
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/praca");
});

const openEntry = (page: Page) => page.getByTestId("study-journal").getByRole("button", { name: /^(Wpis|Dokończ wpis)$/ }).click();

test("szkic z treścią zostaje na swojej budowie po przełączeniu, a „Przenieś” zmienia ją świadomie", async ({ page }) => {
  const sheet = page.getByTestId("journal-entry-sheet");
  await openEntry(page);
  await sheet.getByLabel("Co się dzieje?").fill("Niedokończony");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  await page.getByRole("tab", { name: "Budowa", exact: true }).click();
  await page.getByRole("button", { name: /Polna 2/ }).first().click();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await openEntry(page);
  await expect(sheet.getByRole("button", { name: "Budowa: Lipowa 5. Zmień" })).toBeVisible();
  await expect(sheet.getByTestId("draft-site-note")).toContainText("Lipowa 5");
  await sheet.getByRole("button", { name: "Przenieś na Polna 2" }).click();
  await expect(sheet.getByRole("button", { name: "Budowa: Polna 2. Zmień" })).toBeVisible();
  await expect(sheet.getByTestId("draft-site-note")).toHaveCount(0);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Niedokończony");
});

test("budowa wpisana bez zatwierdzenia przed zamknięciem arkusza: wpis idzie na nową budowę", async ({ page }) => {
  const sheet = page.getByTestId("journal-entry-sheet");
  await openEntry(page);
  await sheet.getByLabel("Co się dzieje?").fill("Nowa robota");
  await sheet.getByRole("button", { name: "Budowa: Lipowa 5. Zmień" }).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("Polna 2");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await openEntry(page);
  await expect(sheet.getByRole("button", { name: "Budowa: Polna 2. Zmień" })).toBeVisible();
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toHaveCount(0);
  const journal = page.getByTestId("study-journal");
  await journal.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Polna 2" }).click();
  await expect(journal.locator("[data-journal-entry]").filter({ hasText: "Nowa robota" })).toHaveCount(1);
});

test("aplikacja zamknięta w trakcie zmniejszania zdjęcia: po powrocie zdjęcie jest w szkicu", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit w Playwrightcie na Windowsie: brak Blob w IndexedDB");
  const sheet = page.getByTestId("journal-entry-sheet");
  await openEntry(page);
  await sheet.getByLabel("Co się dzieje?").fill("Podejście pod zlew");
  // Zmniejszanie, które nigdy się nie kończy: tak wygląda telefon zamykający aplikację w połowie.
  await page.evaluate(() => { window.createImageBitmap = () => new Promise(() => undefined); });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await sheet.locator('input[type="file"]').first().setInputFiles({ name: "z.png", mimeType: "image/png", buffer: png });
  await expect.poll(() => page.evaluate(() => new Promise<number>((ok) => {
    const open = indexedDB.open("kaczy-photo-queue");
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("photos")) { db.close(); ok(0); return; }
      const all = db.transaction("photos").objectStore("photos").count();
      all.onsuccess = () => { db.close(); ok(all.result); };
    };
  }))).toBe(1);

  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 5).getTime());
  await page.reload();
  await expect(page.getByText("Dokończono zdjęcie z przerwanego wpisu")).toBeVisible();
  await openEntry(page);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Podejście pod zlew");
  await expect(sheet.locator("img")).toHaveCount(1);
});

test("„Zapisz wpis” w trakcie dyktowania czeka na ostatnie zdanie", async ({ page }) => {
  const sheet = page.getByTestId("journal-entry-sheet");
  await openEntry(page);
  await sheet.getByLabel("Co się dzieje?").fill("Kuchnia");
  await sheet.getByRole("button", { name: "Dyktuj", exact: true }).click();
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("[data-journal-entry]").filter({ hasText: "Kuchnia zawór do wymiany" })).toHaveCount(1);
  await openEntry(page);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("");
});

test("zamknięcie edycji w trakcie dyktowania: zdanie zostaje w zmianach tego wpisu, nie w szkicu nowego", async ({ page }) => {
  const sheet = page.getByTestId("journal-entry-sheet");
  await page.locator("[data-journal-entry]").filter({ hasText: "Stary wpis" }).getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Edytuj wpis" }).click();
  await sheet.getByRole("button", { name: "Dyktuj", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("edit-draft-notice")).toContainText("Stary wpis zawór do wymiany");
  await openEntry(page);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("");
});
