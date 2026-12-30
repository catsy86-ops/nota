import { test, expect, type Page } from "@playwright/test";
import { createReadStream, existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { addNote } from "./helpers";

// Faza 9: szukanie po znaczeniu za flagą „meaningSearch”. Model (~135 MB) nie jest w repo: pełny przepływ działa,
// gdy `NOTKI_AI_MODEL_DIR` wskazuje katalog z `model_quantized.onnx`, `tokenizer.json` i `tokenizer_config.json`
// (rewizja z `src/lib/ai/model.ts`). Adresy Hugging Face są wtedy przekierowane na lokalny serwer z tymi plikami —
// test nie idzie do sieci (a 118 MB nie mieści się w `route.fulfill`, limit kanału DevTools to 100 MB).

const MODEL_DIR = process.env.NOTKI_AI_MODEL_DIR ?? "";
const HF = /^https:\/\/huggingface\.co\/Xenova\/multilingual-e5-small\/resolve\/[0-9a-f]{40}\/(.+)$/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.features.v1", JSON.stringify({ meaningSearch: true }));
  });
});

async function openModelCard(page: Page) {
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Ogólne" }).click();
  await page.getByRole("button", { name: /^Pokaż: włączone 1 z 6/ }).click();
  const card = page.getByTestId("meaning-model");
  await card.scrollIntoViewIfNeeded();
  return card;
}

test("karta modelu: bez pobranego modelu proponuje pobranie, nic nie idzie do sieci samo", async ({ page }) => {
  const hf: string[] = [];
  page.on("request", (r) => { if (r.url().includes("huggingface.co")) hf.push(r.url()); });
  await page.goto("/");
  const card = await openModelCard(page);
  await expect(card.getByRole("button", { name: /Pobierz model \(\d+ MB\)/ })).toBeVisible();
  await expect(card).toContainText("notatki prywatne są pomijane");
  expect(hf).toEqual([]);
});

test("z modelem: pobranie, indeks, wyszukiwanie innymi słowami, podobne notatki i link", async ({ page }) => {
  test.skip(!MODEL_DIR || !existsSync(join(MODEL_DIR, "model_quantized.onnx")), "brak NOTKI_AI_MODEL_DIR z plikami modelu");
  test.setTimeout(240_000);
  const server: Server = createServer((req, res) => {
    const name = (req.url ?? "").split("/").pop() ?? "";
    const file = join(MODEL_DIR, name);
    if (!/^[\w.]+$/.test(name) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "access-control-allow-origin": "*", "content-type": "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  page.on("close", () => server.close());
  await page.route(HF, (route) => route.fulfill({
    status: 302,
    headers: { location: `http://127.0.0.1:${port}/${HF.exec(route.request().url())![1].split("/").pop()}`, "access-control-allow-origin": "*" },
  }));
  await page.goto("/");
  await addNote(page, "Kaloryfer w łazience", "Odkręcić zawór odpowietrzający kluczykiem, aż zamiast powietrza poleci woda.");
  await addNote(page, "Zakupy na sobotę", "Mleko, chleb, masło i jajka.");
  await addNote(page, "Ciśnienie w piecu", "Manometr pokazuje 0,8 bara — dopuścić wody do instalacji grzewczej.");

  const card = await openModelCard(page);
  await card.getByRole("button", { name: /Pobierz model/ }).click();
  await expect(card.getByRole("status")).toContainText(/Gotowe: 3 notatki w indeksie/, { timeout: 180_000 });
  await page.keyboard.press("Escape");

  // „grzejnik” nie występuje w żadnej notatce — trafienie tylko po znaczeniu.
  await page.getByRole("searchbox").first().fill("jak odpowietrzyć grzejnik");
  await expect(page.getByRole("heading", { name: "Kaloryfer w łazience" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Zakupy na sobotę" })).toHaveCount(0);
  await page.getByRole("searchbox").first().fill("");

  // Czytnik: podobne notatki i dopisanie linku z Cofnij.
  // Czytnik pierwszej (ostatnio dodanej) notatki: Home + spacja, jak w reader-side-panel.spec.
  const reader = page.getByRole("dialog", { name: "Ciśnienie w piecu" });
  await expect(async () => {
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Home");
    await page.keyboard.press(" ");
    await expect(reader).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  const similar = reader.locator("[data-similar-notes]");
  await expect(similar).toBeVisible({ timeout: 30_000 });
  await expect(similar.getByRole("button", { name: "Kaloryfer w łazience" })).toBeVisible();
  await similar.getByRole("listitem").filter({ hasText: "Kaloryfer w łazience" }).getByRole("button", { name: "Dodaj link" }).click();
  await expect(page.getByText("Dodano link do „Kaloryfer w łazience”")).toBeVisible();

  // Po przeładowaniu indeks jest z IndexedDB — nic nie liczy się od nowa, model z pamięci podręcznej.
  await page.keyboard.press("Escape");
  await page.reload();
  const again = await openModelCard(page);
  await expect(again.getByRole("status")).toContainText(/Gotowe: 3 notatki/, { timeout: 60_000 });
  await again.getByRole("button", { name: "Usuń model z urządzenia" }).click();
  await expect(again.getByRole("button", { name: /Pobierz model/ })).toBeVisible();
});
