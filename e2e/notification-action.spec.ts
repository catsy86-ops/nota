import { test, expect, type Page } from "@playwright/test";

/** Notatka z przypomnieniem za godzinę, wpisana przed startem aplikacji. */
async function seedReminder(page: Page, title: string) {
  await page.addInitScript(({ title }) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const now = Date.now();
    localStorage.setItem("kaczy-notes-data", JSON.stringify([{
      id: "r1", title, content: "", color: "default", pinned: false, archived: false, trashed: false,
      trashedAt: null, labels: [], reminder: now + 60 * 60 * 1000, priority: "none", images: [], checklist: [],
      folderId: null, order: 0, createdAt: now, updatedAt: now,
    }]));
  }, { title });
}

// Przycisk „Gotowe” w powiadomieniu przy zamkniętej aplikacji: worker otwiera `/notatka/<id>?akcja=done`.
test("akcja z powiadomienia przy zamkniętej aplikacji odhacza przypomnienie raz", async ({ page }) => {
  await seedReminder(page, "Odebrać rury z hurtowni");
  await page.goto("/");
  await expect(page.getByText("Odebrać rury z hurtowni")).toBeVisible();
  // Znacznik zostawia service worker przy stuknięciu w powiadomienie.
  await page.evaluate(async () => { await (await caches.open("notki-push")).put("/__action-mark", new Response(JSON.stringify({ key: "done:r1", at: Date.now() }))); });
  await page.goto("/notatka/r1?akcja=done");

  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Przypomnienie odhaczone" })).toBeVisible();
  // Parametr znika, żeby odświeżenie nie wykonało akcji drugi raz.
  await expect(page).not.toHaveURL(/akcja=/);
  // „Gotowe” załatwia termin w tle — edytor się nie otwiera.
  await expect(page.getByPlaceholder("Treść notatki...")).toHaveCount(0);
  await expect(page).not.toHaveURL(/notatka/);
  // Adres zmienia się, zanim React narysuje listę; link wysłany w tej samej chwili scaliłby się z pierwszym.
  await page.waitForTimeout(700); // czas: przerwa między dwoma linkami, jak u człowieka
  // Późniejszy link do tej samej notatki, bez przeładowania, już ją otwiera.
  await page.evaluate(() => { history.pushState(null, "", "/notatka/r1"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await expect(page.getByPlaceholder("Treść notatki...")).toBeVisible();

  await page.goto("/przypomnienia");
  await expect(page.getByText("Odebrać rury z hurtowni")).toHaveCount(0);
});

test("ten sam adres z obcej strony niczego nie odhacza, dopóki nie potwierdzisz", async ({ page }) => {
  await seedReminder(page, "Odebrać rury z hurtowni");
  await page.goto("/notatka/r1?akcja=done");
  const ask = page.locator("[data-sonner-toast]").filter({ hasText: "Odhaczyć termin „Odebrać rury z hurtowni”?" });
  await expect(ask).toBeVisible();
  await expect(page).not.toHaveURL(/akcja=/);
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Przypomnienie odhaczone" })).toHaveCount(0);
  await ask.getByRole("button", { name: "Odhacz" }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Przypomnienie odhaczone" })).toBeVisible();
});

// A5: odpowiedź wpisana w polu powiadomienia alarmu (APK) przychodzi do strony zdarzeniem okna — tu wysyłamy je ręcznie.
test("„Odłóż do…” z pola powiadomienia: zrozumiały tekst przesuwa termin, niezrozumiały zostawia bez zmian", async ({ page }) => {
  await seedReminder(page, "Odebrać rury z hurtowni");
  await page.goto("/");
  await expect(page.getByText("Odebrać rury z hurtowni")).toBeVisible();
  const send = (text: string) => page.evaluate((text) => window.dispatchEvent(new CustomEvent("notki:notification-input", { detail: { kind: "snooze-at", text, noteId: "r1" } })), text);
  await send("bla bla");
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Nie rozpoznano terminu „bla bla”" })).toBeVisible();
  await send("jutro 9:00");
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Odłożono do" })).toBeVisible();
});

test("„Dopisz do Skrzynki” z pola powiadomienia zapisuje notatkę w Skrzynce", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.waitForFunction(() => document.querySelector("main") !== null);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("notki:notification-input", { detail: { kind: "inbox", text: "Kupić kolanka 16\nna Lipową" } })));
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Zapisano w skrzynce" })).toBeVisible();
  await page.goto("/skrzynka");
  await expect(page.getByText("Kupić kolanka 16")).toBeVisible();
});
