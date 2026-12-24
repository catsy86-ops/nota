import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { waitForSaved } from "./helpers";

// Przegląd OWASP 2026-12-24: kto nie zna hasła skarbca, odzyskuje z kopii dziennej wszystko poza notatkami prywatnymi.

const PASSWORD = "stol-krzeslo-lampa-2026";

test("cały dokument z kopii bez hasła: reszta wraca, a notatka prywatna zostaje zaszyfrowana i otwiera ją to samo hasło", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "OPFS z createWritable sprawdzany w Chromium");
  test.setTimeout(120_000);
  const now = Date.now();
  const mk = (id: string, title: string) => ({
    id, title, content: `Treść: ${title}`, color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
    labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: now, updatedAt: now,
  });
  await page.addInitScript((notes) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy-notes-data", JSON.stringify(notes));
  }, [mk("taj", "Tajny plan"), mk("zos", "Zwykła notatka")]);
  await page.goto("/");
  const card = (text: string) => page.locator("[data-note-id]").filter({ hasText: text });
  await expect(card("Tajny plan")).toBeVisible();

  // Kopia dzienna, w której „Tajny plan” jest jeszcze jawny.
  await expect(async () => {
    const files = await page.evaluate(async () => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      delete (document as unknown as { visibilityState?: string }).visibilityState;
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("kopie-dzienne", { create: true });
      const names: string[] = [];
      for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
      return names;
    });
    expect(files.some((f) => f.endsWith(".nkopia"))).toBe(true);
  }).toPass({ timeout: 20_000 });

  await card("Tajny plan").hover();
  await card("Tajny plan").getByRole("button", { name: "Więcej opcji" }).click();
  await card("Tajny plan").getByRole("button", { name: "Zablokuj (notatka prywatna)" }).click();
  const setup = page.getByRole("dialog", { name: "Ustaw hasło skarbca" });
  await setup.getByLabel("Hasło skarbca").fill(PASSWORD);
  await setup.getByLabel("Powtórz hasło").fill(PASSWORD);
  await setup.getByLabel("Rozumiem, że zapomnianego hasła nie da się odzyskać.").check();
  await setup.getByRole("button", { name: "Ustaw hasło" }).click();
  const recovery = page.getByRole("dialog", { name: "Zapisz kod awaryjny" });
  await recovery.getByLabel("Kod jest zapisany w bezpiecznym miejscu.").check();
  await recovery.getByRole("button", { name: "Gotowe" }).click();
  await expect(page.getByText("Notatka zablokowana")).toBeVisible();

  // Notatka dopisana po kopii: po wymianie ma zniknąć.
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill("Późniejsza");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(card("Późniejsza")).toBeVisible();
  await waitForSaved(page);
  await page.reload(); // przeładowanie zamyka skarbiec
  await expect(card("Zwykła notatka")).toBeVisible();

  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Kopia i dane" }).click();
  await page.getByRole("button", { name: /Przywróć notatki z kopii z/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Przywróć z dnia/ });
  await dialog.getByRole("button", { name: "Przywróć bez notatek prywatnych…" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Przywrócić cały dokument?" });
  await expect(confirm).toContainText("Skarbiec i notatki prywatne zostaną takie jak teraz. 1 notatka jawna w kopii, a dziś prywatna, nie wróci.");
  const axe = await new AxeBuilder({ page }).include('[role="alertdialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  const reloaded = page.waitForEvent("load", { timeout: 30_000 });
  await confirm.getByRole("button", { name: "Przywróć cały dokument" }).click();
  await reloaded;

  await expect(card("Zwykła notatka")).toBeVisible();
  await expect(card("Późniejsza")).toHaveCount(0);
  await expect(page.getByText("Tajny plan")).toHaveCount(0);
  const locked = page.locator('[data-note-id="taj"]');
  await expect(locked).toBeVisible();
  await locked.click();
  const unlock = page.getByRole("dialog").filter({ has: page.getByLabel("Hasło skarbca") });
  await unlock.getByLabel("Hasło skarbca").fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Tajny plan").first()).toBeVisible();
});
