import { test, expect, type Page } from "@playwright/test";
import { addNote } from "./helpers";

// Faza 7: folder `.md` w obie strony. Zamiast okna wyboru folderu — prawdziwy katalog z prywatnego systemu plików
// przeglądarki (OPFS): ten sam `FileSystemDirectoryHandle` z `entries()`, `createWritable()` i `removeEntry()`.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.features.v1", JSON.stringify({ diskFolder: true }));
    (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("notki-e2e", { create: true });
  });
});

const readFile = (page: Page, path: string) => page.evaluate(async (p) => {
  let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("notki-e2e");
  const parts = p.split("/");
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
  try { return await (await (await dir.getFileHandle(parts[parts.length - 1])).getFile()).text(); } catch { return null; }
}, path);

const writeFile = (page: Page, path: string, text: string) => page.evaluate(async ([p, t]) => {
  let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("notki-e2e", { create: true });
  const parts = p.split("/");
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const w = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await w.write(t);
  await w.close();
}, [path, text] as const);

async function openFolderCard(page: Page) {
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Kopia i dane" }).click();
  return page.getByTestId("folder-sync");
}

test("folder .md: notatka trafia do pliku, zmiana i nowy plik z dysku wracają do aplikacji", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry("notki-e2e", { recursive: true }).catch(() => {}); });
  await addNote(page, "Zakupy", "Mleko");

  const card = await openFolderCard(page);
  await card.getByRole("button", { name: "Wybierz folder" }).click();
  await expect(card.getByRole("status")).toContainText("1 plik zapisany");
  await expect.poll(() => readFile(page, "Zakupy.md")).toContain("Mleko");
  expect(await readFile(page, ".notki/stan.json")).toContain("Zakupy.md");

  const original = (await readFile(page, "Zakupy.md"))!;
  await writeFile(page, "Zakupy.md", original.replace("Mleko", "Mleko i kawa"));
  await writeFile(page, "Budowa/Rury.md", "PEX 16 mm\n\n- [ ] kolano");
  await card.getByRole("button", { name: "Synchronizuj teraz" }).click();
  await expect(card.getByRole("status")).toContainText("zmieniona z dysku");
  await expect(card.getByRole("status")).toContainText("nowa notatka");

  await page.keyboard.press("Escape");
  await expect(page.getByText("Mleko i kawa")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rury" })).toBeVisible();
  // Nowy plik dostaje frontmatter w następnym przebiegu (po zmianie w notatkach — sam, bez klikania).
  await expect.poll(() => readFile(page, "Budowa/Rury.md"), { timeout: 15_000 }).toContain('title: "Rury"');
});

test("folder .md: po przeładowaniu folder jest pamiętany i synchronizuje się bez ponownego wyboru", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry("notki-e2e", { recursive: true }).catch(() => {}); });
  const card = await openFolderCard(page);
  await card.getByRole("button", { name: "Wybierz folder" }).click();
  await expect(card.getByRole("status")).toContainText(/bez zmian|zapisan/);

  await page.reload();
  await writeFile(page, "Z dysku.md", "Notatka dopisana w innym programie");
  await expect(page.getByRole("heading", { name: "Z dysku" })).toBeVisible({ timeout: 40_000 });
  const again = await openFolderCard(page);
  await expect(again.getByText("notki-e2e")).toBeVisible();
  await again.getByRole("button", { name: "Odłącz folder" }).click();
  await expect(again.getByRole("button", { name: "Wybierz folder" })).toBeVisible();
  expect(await readFile(page, "Z dysku.md")).not.toBeNull();
});
