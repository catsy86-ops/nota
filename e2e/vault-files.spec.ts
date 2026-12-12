import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * K6.3 (plan Skarbca — krypto, §4): pliki w notatce prywatnej — dodanie, miniatura, podgląd, pobranie, usunięcie
 * z „Cofnij”, nic jawnego w dokumencie, nic odszyfrowanego po blokadzie skarbca.
 */

const TITLE = "Umowa najmu";
const PASSWORD = "stol-krzeslo-lampa-2026";
const FILE_NAME = "skan-umowy.png";
// 1×1 px PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

function card(page: Page, text: string) {
  return page.locator("[data-note-id]").filter({ hasText: text });
}

async function addPrivateNote(page: Page) {
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(TITLE);
  await page.getByPlaceholder("Treść notatki...").fill("Skan w załączniku");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  const c = card(page, TITLE);
  await c.hover();
  await c.getByRole("button", { name: "Więcej opcji" }).click();
  await c.getByRole("button", { name: "Zablokuj (notatka prywatna)" }).click();
  const dialog = page.getByRole("dialog", { name: "Ustaw hasło skarbca" });
  await dialog.getByLabel("Hasło skarbca").fill(PASSWORD);
  await dialog.getByLabel("Powtórz hasło").fill(PASSWORD);
  await dialog.getByLabel("Rozumiem, że zapomnianego hasła nie da się odzyskać.").check();
  await dialog.getByRole("button", { name: "Ustaw hasło" }).click();
  const recovery = page.getByRole("dialog", { name: "Zapisz kod awaryjny" });
  await recovery.getByLabel("Kod jest zapisany w bezpiecznym miejscu.").check();
  await recovery.getByRole("button", { name: "Gotowe" }).click();
  await expect(page.getByText("Notatka zablokowana")).toBeVisible();
}

/** Surowe rekordy IndexedDB dokumentu (dziennik aktualizacji Yjs) jako tekst. */
async function dumpDocIdb(page: Page): Promise<string> {
  return page.evaluate(() => new Promise<string>((resolve, reject) => {
    const open = indexedDB.open("kaczy-yjs-v1");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction("updates").objectStore("updates").getAll();
      req.onsuccess = () => {
        const dec = new TextDecoder("latin1");
        const out = (req.result as Uint8Array[]).map((u) => dec.decode(u)).join("\n");
        db.close();
        resolve(out);
      };
      req.onerror = () => reject(req.error);
    };
  }));
}

test("plik w notatce prywatnej: dodanie, podgląd, pobranie, usunięcie z „Cofnij”, blokada @smoke", async ({ page }) => {
  await addPrivateNote(page);
  await card(page, TITLE).getByText(TITLE).click();
  const panel = card(page, TITLE).getByTestId("vault-files-panel");
  await expect(panel.getByRole("button", { name: "Dodaj plik" })).toBeVisible();

  await panel.getByTestId("vault-file-input").setInputFiles({ name: FILE_NAME, mimeType: "image/png", buffer: PNG });
  const row = panel.getByTestId("vault-file-row").filter({ hasText: FILE_NAME });
  await expect(row).toContainText("zaszyfrowany");
  // Miniatura odszyfrowana z własnego blobu.
  await expect(row.locator("img")).toHaveAttribute("src", /^blob:/);

  // Dostępność panelu (WCAG 2.2 AA, jak `a11y.spec.ts`).
  const axe = await new AxeBuilder({ page }).include("[data-testid=vault-files-panel]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Podgląd obrazu tylko w <img> pod wierszem.
  await row.getByRole("button", { name: `Otwórz ${FILE_NAME}` }).click();
  await expect(row.getByRole("img", { name: FILE_NAME })).toBeVisible();

  // Pobranie: oryginalna nazwa i te same bajty.
  const [download] = await Promise.all([page.waitForEvent("download"), row.getByRole("button", { name: `Pobierz ${FILE_NAME}` }).click()]);
  expect(download.suggestedFilename()).toBe(FILE_NAME);
  expect(Buffer.compare(readFileSync(await download.path()), PNG)).toBe(0);

  // Nazwa pliku jest tylko w szyfrogramie — surowy dziennik dokumentu w IndexedDB jej nie zawiera.
  await expect.poll(() => dumpDocIdb(page)).toContain("vaultBlobs");
  expect(await dumpDocIdb(page)).not.toContain(FILE_NAME);

  // Usunięcie i „Cofnij” przywraca plik.
  await row.getByRole("button", { name: `Usuń ${FILE_NAME}` }).click();
  await expect(row).toHaveCount(0);
  await page.locator("[data-sonner-toast]").filter({ hasText: "Usunięto plik" }).getByRole("button", { name: "Cofnij" }).click();
  await expect(panel.getByTestId("vault-file-row").filter({ hasText: FILE_NAME })).toBeVisible();

  // Blokada skarbca: kafel z kłódką, nazwy pliku ani adresów blob: w DOM nie ma.
  await card(page, TITLE).getByRole("button", { name: "Zapisz" }).click();
  await page.keyboard.press("Control+k");
  await page.getByRole("option", { name: /Zablokuj prywatne notatki teraz/ }).click();
  await expect(page.locator("[data-private-tile]").first()).toContainText("Odblokuj");
  const html = await page.content();
  expect(html).not.toContain(FILE_NAME);
  expect(html).not.toContain("blob:");
});

/** Typy rekordów w `imageStore` (baza `kaczy-images-v1`). */
async function imageTypes(page: Page): Promise<string[]> {
  return page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const open = indexedDB.open("kaczy-images-v1");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("images")) { db.close(); resolve([]); return; }
      const req = db.transaction("images").objectStore("images").getAll();
      req.onsuccess = () => { db.close(); resolve((req.result as { type: string }[]).map((r) => r.type)); };
      req.onerror = () => reject(req.error);
    };
  }));
}

test("wklejony obraz w notatce prywatnej trafia tylko do skarbca, nie jawnie do bazy obrazów (przegląd K6.3, M-1)", async ({ page }) => {
  await addPrivateNote(page);
  await card(page, TITLE).getByText(TITLE).click();
  // Panel ładuje się leniwie — wklejenie przed jego montażem nie miałoby słuchacza.
  await expect(card(page, TITLE).getByTestId("vault-files-panel").getByRole("button", { name: "Dodaj plik" })).toBeVisible();
  const body = card(page, TITLE).getByPlaceholder("Treść notatki...");
  await body.click();
  await page.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "wklejony.png", { type: "image/png" }));
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, PNG.toString("base64"));
  const panel = card(page, TITLE).getByTestId("vault-files-panel");
  await expect(panel.getByTestId("vault-file-row").filter({ hasText: "wklejony.png" })).toBeVisible();
  const types = await imageTypes(page);
  expect(types.length).toBeGreaterThan(0);
  expect(types.every((t) => t === "application/x-notki-vault")).toBe(true);
});
