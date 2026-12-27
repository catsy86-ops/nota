import { test, expect, type Page } from "@playwright/test";
import { DXF_H as H, DXF_W as W, planDxf } from "./helpers/plans";

// Plan końcowy P6: plany z DXF (np. z ODA File Converter). DXF powstaje w teście (`planDxf`): rzut 20 × 12 m w milimetrach
// ($INSUNITS 4), warstwy ZW (niebieska), KAN (zielona) i ARCH (wyłączona w pliku), rura 10 m, łuk, polilinia z łukiem,
// opis „%%c25 ZW” (średnica w zapisie DXF) i trzy wstawienia bloku ZAWOR. Import, skala z jednostek, kafle z wektora, warstwy, szukanie, pomiar.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1280, height: 900 });
});

/** Klik w punkt rysunku (milimetry DXF) — przeliczenie na piksele rastra i ekran przez widok z atrybutów płótna. */
async function clickWorld(page: Page, x: number, y: number, dx = 0, dy = 0) {
  const canvas = page.getByTestId("plan-canvas");
  const box = (await canvas.boundingBox())!;
  const [s, tx, ty, iw] = await Promise.all(["data-scale", "data-tx", "data-ty", "data-image-w"].map(async (a) => Number(await canvas.getAttribute(a))));
  const k = iw / W;
  await page.mouse.click(box.x + tx + x * k * s + dx, box.y + ty + (H - y) * k * s + dy);
}

test("Plany z DXF: skala z jednostek, kafle z wektora, warstwy, szukanie, pomiar z przyciąganiem", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/plany");
  await page.getByRole("button", { name: "Nowa analiza" }).click();
  const dialog = page.getByTestId("plan-new");
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Rzut parteru.dxf", mimeType: "application/octet-stream", buffer: planDxf() });
  await expect(dialog.getByText("DXF · warstwy: 3 · skala z jednostek (mm)")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByLabel("Nazwa analizy")).toHaveValue("Rzut parteru");
  await dialog.getByRole("button", { name: "Utwórz analizę" }).click();

  const editor = page.getByTestId("plan-editor");
  // Skala z $INSUNITS: szerokość rysunku 20 m — kalibracja od razu.
  await expect(editor.getByTestId("plan-scale")).toContainText("z odcinka 20 m");
  // Kafle z wektora już przy dopasowanym widoku (DXF zastępuje podkład).
  await expect.poll(async () => Number(await page.getByTestId("plan-background").getAttribute("data-tiles")), { timeout: 20_000 }).toBeGreaterThan(0);

  // Warstwy: ARCH wyłączona w pliku; elementy bloku na warstwie „0” dziedziczą warstwę wstawienia (ZW).
  const layers = editor.getByTestId("plan-layers");
  await expect(layers).toContainText("2 z 3");
  await layers.getByRole("checkbox", { name: "Warstwa ARCH" }).click();
  await expect(layers).toContainText("3 z 3");
  await layers.getByRole("button", { name: "Żadna" }).click();
  await expect(layers).toContainText("0 z 3");
  await layers.getByRole("button", { name: "Wszystkie" }).click();

  // Szukanie w tekście DXF.
  const search = editor.getByTestId("plan-search");
  await search.getByRole("searchbox", { name: "Szukaj na planie" }).fill("ø25");
  await expect(search.getByTestId("plan-search-count")).toHaveText("Trafienia: 1");
  await search.getByRole("searchbox", { name: "Szukaj na planie" }).fill("");

  // Pomiar rury 10 m: kliknięcia obok końców przyciągają się do linii DXF.
  await editor.getByRole("button", { name: "Dopasuj do ekranu" }).click();
  await editor.getByRole("radio", { name: "Pomiar", exact: true }).click();
  const measure = editor.getByTestId("plan-measure");
  await clickWorld(page, 1000, 1000, 6, -5);
  await clickWorld(page, 11000, 1000, -5, 6);
  await expect(measure.getByTestId("plan-measure-result")).toHaveText(/^10,00 m$/);

  // P8: trasy z warstwy ZW (rura w kształcie L i krzyżyki trzech zaworów) — do weryfikacji, rura ze średnicą z opisu.
  await editor.getByRole("radio", { name: "Zaznacz", exact: true }).click();
  const tools = editor.getByTestId("plan-drawing-tools");
  await expect(tools.getByLabel("Trasy z warstwy")).toHaveValue(/\d/);
  await tools.getByRole("button", { name: "Utwórz trasy z warstwy" }).click();
  await expect(editor.locator("[data-route]")).toHaveCount(7);
  await editor.getByRole("button", { name: "Zestawienie" }).click();
  await expect(editor.getByTestId("plan-materials")).toContainText("25");
  await editor.getByRole("button", { name: "Zestawienie" }).click();

  // Bloki → symbole: ZAWOR ×3 jako zawory; drugie „Wstaw” niczego nie dubluje.
  const blocks = editor.getByTestId("plan-blocks");
  await expect(blocks).toContainText("ZAWOR ×3");
  await blocks.getByLabel("Symbol dla bloku ZAWOR").selectOption("valve");
  await blocks.getByRole("button", { name: "Wstaw symbole (3)" }).click();
  await expect(editor.locator("[data-symbol='valve']")).toHaveCount(3);
  await blocks.getByRole("button", { name: "Wstaw symbole (3)" }).click();
  await expect(editor.locator("[data-symbol='valve']")).toHaveCount(3);

  // Fala 0.3: rysunek z importu jest w pamięci urządzenia (IndexedDB) — po odświeżeniu kafle idą bez parsowania od nowa.
  const cached = () => page.evaluate(() => new Promise<number>((resolve) => {
    const req = indexedDB.open("notki-plan-vector-v1");
    req.onerror = () => resolve(-1);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("vectors")) { db.close(); resolve(0); return; }
      const count = db.transaction("vectors").objectStore("vectors").count();
      count.onsuccess = () => { db.close(); resolve(count.result); };
    };
  }));
  // Rysunek + klucz kolejności LRU.
  await expect.poll(cached).toBe(2);
  await page.reload();
  await expect.poll(async () => Number(await page.getByTestId("plan-background").getAttribute("data-tiles")), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(editor.getByTestId("plan-layers")).toContainText("3 z 3");
});
