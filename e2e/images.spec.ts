import { test, expect, type Page } from "@playwright/test";
import * as Y from "yjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashImage } from "../src/lib/imageHash";

// 1×1 px PNG.
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_DATA_URL = `data:image/png;base64,${PNG_B64}`;

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

async function openSettings(page: Page) {
  // Na telefonie pasek boczny jest schowany, a Ustawienia leżą pod „Więcej” na dolnym pasku.
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Więcej", exact: true }).click();
    await page.getByRole("button", { name: "Ustawienia" }).last().click();
  } else await page.getByRole("button", { name: "Ustawienia" }).first().click();
}

async function openSyncTab(page: Page) {
  await openSettings(page);
  await page.getByRole("tab", { name: "Sync" }).click();
}

async function openDataTab(page: Page) {
  await openSettings(page);
  await page.getByRole("tab", { name: "Dane" }).click();
}

const DOT = { name: "kropka.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") };

async function addNoteWithImage(page: Page, title: string, file = DOT) {
  // Na telefonie pasek dodawania jest schowany; notatkę zaczyna okrągły przycisk „Nowa notatka”.
  if (isPhone(page)) await page.getByRole("button", { name: "Nowa notatka", exact: true }).click();
  else await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByTitle("Dodaj obrazek").click(),
  ]);
  await chooser.setFiles(file);
  await expect(page.locator('img[src^="blob:"]')).toHaveCount(1); // podgląd w pasku dodawania
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  // Rozwinięty pasek wygasa z animacją, wciąż z polem „Tytuł” i starym tytułem —
  // bez czekania następne `getByPlaceholder("Tytuł")` trafia czasem na dwa pola.
  await expect(page.getByPlaceholder("Tytuł")).toHaveCount(0);
}

const cardImage = (page: Page, title: string) =>
  page.locator("[data-note-id]").filter({ hasText: title }).locator('img[src^="blob:"]');

async function mergeSyncFile(page: Page, file: string) {
  await openSyncTab(page);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Scal z pliku" }).click(),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByText(/^Scalono/)).toBeVisible();
  await page.keyboard.press("Escape");
}

test("obraz przeżywa przeładowanie i jedzie plikiem synchronizacji na drugie urządzenie", async ({ browser }) => {
  const title = `Z obrazkiem ${Date.now()}`;
  const a = await (await browser.newContext()).newPage();
  await open(a);
  await addNoteWithImage(a, title);
  await expect(cardImage(a, title)).toHaveCount(1);

  await a.reload();
  await expect(cardImage(a, title)).toHaveCount(1);

  await openSyncTab(a);
  const [download] = await Promise.all([
    a.waitForEvent("download"),
    a.getByRole("button", { name: "Zapisz plik synchronizacji" }).click(),
  ]);
  const file = (await download.path())!;

  const b = await (await browser.newContext()).newPage();
  await open(b);
  await mergeSyncFile(b, file);
  await expect(cardImage(b, title)).toHaveCount(1);
  expect(await cardImage(b, title).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
});

test("duże zdjęcie na karcie notatki jest zmniejszone, a w podglądzie pełne", async ({ page }) => {
  const title = `Duże zdjęcie ${Date.now()}`;
  await open(page);
  const jpeg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 1200;
    c.getContext("2d")!.fillRect(0, 0, 800, 600);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  await addNoteWithImage(page, title, { name: "zdjecie.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") });
  const width = (img: ReturnType<typeof cardImage>) => img.evaluate((i: HTMLImageElement) => i.naturalWidth);
  await expect.poll(() => width(cardImage(page, title))).toBe(720);
  await page.getByRole("button", { name: "Powiększ obraz 1 z 1" }).click();
  await expect.poll(() => width(page.getByRole("dialog").locator('img[src^="blob:"]'))).toBe(1600);
});

test("pełny backup niesie bajty obrazu i odtwarza je na czystym urządzeniu", async ({ browser }) => {
  const title = `Backup z obrazkiem ${Date.now()}`;
  const a = await (await browser.newContext()).newPage();
  await open(a);
  await addNoteWithImage(a, title);
  await openDataTab(a);
  const [download] = await Promise.all([
    a.waitForEvent("download"),
    a.getByRole("button", { name: "Pobierz pełną kopię teraz" }).click(),
  ]);
  const file = (await download.path())!;

  const b = await (await browser.newContext()).newPage();
  await open(b);
  await openDataTab(b);
  const [chooser] = await Promise.all([
    b.waitForEvent("filechooser"),
    b.getByRole("button", { name: "Przywróć z pliku kopii" }).click(),
  ]);
  await chooser.setFiles(file);
  await b.getByRole("alertdialog").getByRole("button", { name: "Przywróć kopię" }).click();
  await expect(b.getByText(/Przywrócono kopię/)).toBeVisible();
  await b.waitForLoadState("load");
  await expect(cardImage(b, title)).toHaveCount(1);
});

test("kopia zdjęć: część ZIP uzupełnia zdjęcie, którego zabrakło w pełnej kopii @mobile", async ({ browser }) => {
  const title = `Część ${Date.now()}`;
  const a = await (await browser.newContext()).newPage();
  await open(a);
  await addNoteWithImage(a, title);
  await openDataTab(a);
  const [full] = await Promise.all([a.waitForEvent("download"), a.getByRole("button", { name: "Pobierz pełną kopię teraz" }).click()]);
  await a.getByRole("button", { name: "Przygotuj kopię zdjęć" }).click();
  await expect(a.getByRole("list", { name: "Części kopii zdjęć" })).toContainText("Część 1 z 1");
  const [part] = await Promise.all([a.waitForEvent("download"), a.getByRole("button", { name: "Zapisz część 1" }).click()]);
  expect(part.suggestedFilename()).toMatch(/^notki-zdjecia-.*-1-z-1\.zip$/);
  await expect(a.getByRole("button", { name: "Zapisana. Zapisz ponownie część 1" })).toBeVisible();

  // Pełna kopia bez bajtów zdjęcia, jak po przekroczeniu limitu: w notatce zostaje sam skrót.
  const hash = createHash("sha256").update(Buffer.from(PNG_B64, "base64")).digest("hex");
  const file = join(tmpdir(), `kopia-bez-zdjec-${Date.now()}.json`);
  writeFileSync(file, readFileSync((await full.path())!, "utf8").replaceAll(PNG_DATA_URL, hash));

  const b = await (await browser.newContext()).newPage();
  await open(b);
  await openDataTab(b);
  const [chooser] = await Promise.all([b.waitForEvent("filechooser"), b.getByRole("button", { name: "Przywróć z pliku kopii" }).click()]);
  await chooser.setFiles(file);
  await b.getByRole("alertdialog").getByRole("button", { name: "Przywróć kopię" }).click();
  // Bez miejsca na kopię w przeglądarce (WebKit w Playwright) aplikacja pyta, czy plik z obecnymi danymi się zapisał.
  const restored = b.getByText(/Przywrócono kopię/);
  const saved = b.getByRole("button", { name: "Tak, przywróć" });
  await expect(restored.or(saved).first()).toBeVisible();
  if (await saved.isVisible()) await saved.click();
  await expect(restored).toBeVisible();
  await b.waitForEvent("load");
  await expect(b.locator("[data-note-id]").filter({ hasText: title })).toBeVisible();
  await expect(cardImage(b, title)).toHaveCount(0);

  await openDataTab(b);
  await b.getByTestId("photo-parts-input").setInputFiles((await part.path())!);
  await expect(b.getByText("Dodano 1 plik")).toBeVisible();
  await b.keyboard.press("Escape");
  await expect(cardImage(b, title)).toHaveCount(1);
});

test("migracja: obraz ze starego klucza kaczy.images.v2 trafia do nowego store'u, a manifest FNV dostaje SHA-256", async ({ page }) => {
  const title = `Stary obraz ${Date.now()}`;
  const noteId = `stara-${Date.now()}`;

  // Notatka z manifestem w starym formacie (hash FNV) — przychodzi plikiem sync v1 bez bajtów.
  const doc = new Y.Doc();
  const y = new Y.Map<unknown>();
  doc.getMap("notes").set(noteId, y);
  y.set("title", title);
  y.set("content", new Y.Text());
  y.set("imageHashes", [hashImage(PNG_DATA_URL)]);
  y.set("createdAt", Date.now());
  y.set("updatedAt", Date.now());
  const file = join(tmpdir(), `kaczy-sync-v1-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify({
    format: "kaczy-sync", version: 1, exportedAt: Date.now(),
    update: Buffer.from(Y.encodeStateAsUpdateV2(doc)).toString("base64"), images: {},
  }));

  await open(page);
  await mergeSyncFile(page, file);
  const card = page.locator("[data-note-id]").filter({ hasText: title });
  await expect(card.getByRole("img", { name: "Obraz jeszcze nie dotarł na to urządzenie" })).toBeVisible();

  // Bajty leżą pod starym kluczem per notatka — tak jak przed tą wersją aplikacji.
  await page.evaluate(([id, dataUrl]) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open("keyval-store");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction("keyval", "readwrite");
      tx.objectStore("keyval").put([dataUrl], `kaczy.images.v2:${id}`);
      tx.oncomplete = () => { req.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), [noteId, PNG_DATA_URL]);

  await page.reload();
  await expect(cardImage(page, title)).toHaveCount(1);
  const oldKeyLeft = await page.evaluate((id) => new Promise((resolve) => {
    const req = indexedDB.open("keyval-store");
    req.onsuccess = () => {
      const get = req.result.transaction("keyval").objectStore("keyval").get(`kaczy.images.v2:${id}`);
      get.onsuccess = () => { req.result.close(); resolve(get.result !== undefined); };
    };
  }), noteId);
  expect(oldKeyLeft).toBe(false);
});
