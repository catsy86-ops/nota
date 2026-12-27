import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { auditPlan } from "./helpers/plans";

// Plan końcowy P3: plany z PDF (eksport z DWG FastView). PDF powstaje w teście (jsPDF): dwie strony A3 poziomo,
// na drugiej rura, opis „Ø20 ZW” i skala „1:50”. Import z wyborem strony, podkład z rastra strony, ostre kafle z wektora,
// odświeżenie z zachowanym źródłem, DWG z instrukcją konwersji.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1280, height: 900 });
});

function planPdf(): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a3" });
  doc.setFontSize(28);
  doc.text("Strona tytulowa", 80, 120);
  doc.addPage("a3", "landscape");
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(2);
  doc.rect(40, 40, 1110, 760);
  doc.setDrawColor(21, 101, 192);
  doc.setLineWidth(3);
  doc.line(100, 200, 900, 200);
  doc.line(900, 200, 900, 700);
  doc.setFontSize(14);
  doc.text("Ø20 ZW", 400, 190);
  doc.text("Skala 1:50", 1000, 780);
  return Buffer.from(doc.output("arraybuffer"));
}

async function openNew(page: Page) {
  await page.goto("/plany");
  await page.getByRole("button", { name: "Nowa analiza" }).click();
  return page.getByTestId("plan-new");
}

test("Plany z PDF: wybór strony, podkład, ostre kafle z wektora, odświeżenie", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = await openNew(page);
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Instalacje.pdf", mimeType: "application/pdf", buffer: planPdf() });
  const pageSelect = dialog.getByLabel("Strona");
  await expect(pageSelect).toHaveValue("1", { timeout: 30_000 });
  await expect(pageSelect.locator("option")).toHaveText(["Strona 1 z 2", "Strona 2 z 2"]);
  await expect(dialog.getByText(/PDF · .* · ostry przy powiększeniu/)).toBeVisible();
  await pageSelect.selectOption("2");
  await expect(dialog.getByAltText("Podgląd planu")).toBeVisible();
  await expect(dialog.getByLabel("Nazwa analizy")).toHaveValue("Instalacje");
  await expect(dialog.getByRole("button", { name: "Utwórz analizę" })).toBeEnabled();
  await auditPlan(page, "wybór strony PDF", "[data-testid='plan-new']");
  await dialog.getByRole("button", { name: "Utwórz analizę" }).click();

  const editor = page.getByTestId("plan-editor");
  const canvas = editor.getByTestId("plan-canvas");
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");
  // Raster strony A3 (1190 × 842 pt) ma dłuższy bok w granicach podglądu i proporcje strony.
  await expect(canvas).toHaveAttribute("data-scale", /\d/);

  // Skala z opisu arkusza: propozycja „1:50”, po użyciu kalibracja z szerokości strony A3 (1190,55 pt → ok. 21 m).
  const scale = editor.getByTestId("plan-scale");
  await expect(scale.getByTestId("plan-scale-drawing")).toContainText("1:50", { timeout: 20_000 });
  await auditPlan(page, "skala odczytana z PDF i eksport");
  await scale.getByRole("button", { name: "Użyj 1:50" }).click();
  await expect(scale).toContainText(/z odcinka 21(,00\d)? m/);
  await expect(scale.getByTestId("plan-scale-drawing")).toHaveCount(0);

  // Szukanie w tekście PDF: „ø 20” znajduje „Ø20 ZW”, stuknięcie pokazuje ramkę na planie.
  const search = editor.getByTestId("plan-search");
  await search.getByRole("searchbox", { name: "Szukaj na planie" }).fill("ø 20");
  await expect(search.getByTestId("plan-search-count")).toHaveText("Trafienia: 1");
  await search.getByRole("button", { name: /Ø20 ZW/ }).click();
  await expect(editor.getByTestId("plan-search-hits").locator("rect")).toHaveCount(1);
  await search.getByRole("searchbox", { name: "Szukaj na planie" }).fill("");

  // Pomiar (P4): pole ramki rysunku (1110 × 760 pt) — kliknięcia trochę obok narożników przyciągają się do końców linii PDF.
  await editor.getByRole("button", { name: "Dopasuj do ekranu" }).click();
  await editor.getByRole("radio", { name: "Pomiar", exact: true }).click();
  const measure = editor.getByTestId("plan-measure");
  await measure.getByRole("radio", { name: "Pole", exact: true }).click();
  const k = Number(await canvas.getAttribute("data-image-w")) / 1190.55;
  for (const [x, y] of [[40, 40], [1150, 40], [1150, 800], [40, 800]]) await clickImage(page, x * k + 6, y * k - 5);
  const area = await measure.getByTestId("plan-measure-result").textContent();
  // 1110 × 760 pt w skali 1:50 = 262,48 m² (±0,5 %).
  const m2 = Number(/([\d\s,]+) m²/.exec(area ?? "")![1].replace(/\s/g, "").replace(",", "."));
  expect(Math.abs(m2 - 262.48) / 262.48).toBeLessThan(0.005);
  await measure.getByRole("button", { name: "Zapisz pomiar" }).click();
  await expect(measure.getByTestId("plan-measure-saved").locator("li")).toHaveCount(1);
  await expect(editor.getByTestId("plan-measures").locator("[data-measure='area']")).toHaveCount(1);
  // Odcinek przyciąga się do końca linii rury (900, 200)–(900, 700) mimo kliknięcia obok.
  await measure.getByRole("radio", { name: "Odcinek", exact: true }).click();
  await clickImage(page, 900 * k + 7, 200 * k + 4);
  await clickImage(page, 900 * k - 6, 700 * k - 7);
  await expect(measure.getByTestId("plan-measure-result")).toHaveText(/^8,8[12] m$/);
  // Lupa (Fala 0.1): celowanie palcem pokazuje ostre kafle z PDF na poziomie lupy, nie sam podkład. Przy dopasowaniu do
  // ekranu raster jeszcze wystarcza (lupa ma mniej niż piksel rastra na piksel) — najpierw powiększenie.
  if (test.info().project.name === "chromium") {
    const box = (await canvas.boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const fit = Number(await canvas.getAttribute("data-scale"));
    await page.mouse.move(at.x, at.y);
    for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -600);
    await expect.poll(async () => Number(await canvas.getAttribute("data-scale"))).toBeGreaterThan(fit * 4);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x + 2, y: at.y + 2 }] });
    const lens = editor.getByTestId("plan-magnifier");
    await expect(lens).toBeVisible();
    await expect.poll(async () => Number(await lens.getAttribute("data-tiles")), { timeout: 20_000 }).toBeGreaterThan(0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(lens).toHaveCount(0);
  }
  await editor.getByRole("radio", { name: "Zaznacz", exact: true }).click();

  // Eksport (Fala 0.2): rozdzielczość w DPI arkusza, domyślnie 300 DPI — PNG 4961 × 3508 px z kafli PDF, a PDF ma wymiar A3
  // w punktach (wydruk w 100 % zachowuje skalę).
  const exp = editor.getByTestId("plan-export");
  await expect(exp.getByRole("radio", { name: "300 DPI" })).toBeChecked();
  await expect(exp.getByTestId("plan-export-size")).toHaveText("4961 × 3508 px · 300 DPI");
  const pngDownload = page.waitForEvent("download");
  await exp.getByRole("button", { name: "PNG" }).click();
  const png = readFileSync((await (await pngDownload).path())!);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([4961, 3508]);
  const pdfDownload = page.waitForEvent("download");
  await exp.getByRole("button", { name: "PDF" }).click();
  const pdf = readFileSync((await (await pdfDownload).path())!).toString("latin1");
  expect(pdf).toMatch(/\/MediaBox \[0 0 1190\.\d+ 841\.\d+\]/);
  expect(pdf).toContain("/Width 4961");
  // Podkład — bez kafli, rozdzielczość rastra.
  await exp.getByRole("radio", { name: "Podkład" }).click();
  await expect(exp.getByTestId("plan-export-size")).toHaveText(/^4096 × \d+ px · \d+ DPI$/);

  // Powiększenie: kafle z wektora (raster podglądu ma tylko kilka pikseli na punkt PDF).
  await canvas.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("+");
  await expect.poll(async () => Number(await page.getByTestId("plan-background").getAttribute("data-tiles")), { timeout: 20_000 }).toBeGreaterThan(0);

  // Źródło przeżywa odświeżenie — kafle dalej dochodzą z PDF.
  await page.reload();
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("plan-canvas").focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("+");
  await expect.poll(async () => Number(await page.getByTestId("plan-background").getAttribute("data-tiles")), { timeout: 20_000 }).toBeGreaterThan(0);
});

test("Plany z PDF: wszystkie strony naraz, każda jako osobna analiza (PL3)", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = await openNew(page);
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Instalacje.pdf", mimeType: "application/pdf", buffer: planPdf() });
  await dialog.getByRole("checkbox", { name: /Wszystkie strony \(2\)/ }).click({ timeout: 30_000 });
  await expect(dialog.getByLabel("Strona", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Utwórz analizy (2)" }).click();
  await expect(page.getByText("Utworzono analizy: 2")).toBeVisible({ timeout: 40_000 });
  const list = page.getByTestId("plans-list");
  await expect(list.getByText("Instalacje — str. 1")).toBeVisible();
  await expect(list.getByText("Instalacje — str. 2")).toBeVisible();
  // Druga strona ma swój rysunek: tekst ze strony 2 daje się znaleźć.
  await list.getByText("Instalacje — str. 2").click();
  const search = page.getByTestId("plan-editor").getByTestId("plan-search");
  await search.getByRole("searchbox", { name: "Szukaj na planie" }).fill("ø 20");
  await expect(search.getByTestId("plan-search-count")).toHaveText("Trafienia: 1", { timeout: 20_000 });
});

test("Plany: DWG i binarny DXF — instrukcja konwersji zamiast importu", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Rzut.dwg", mimeType: "application/octet-stream", buffer: Buffer.from("AC1032\0\0\0\0\0\0", "latin1") });
  await expect(dialog.getByRole("alert")).toContainText("Eksport → PDF");
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Rzut.dxf", mimeType: "application/octet-stream", buffer: Buffer.from("AutoCAD Binary DXF\r\n\x1a\0", "latin1") });
  await expect(dialog.getByRole("alert")).toContainText("DXF tekstowy");
  await expect(dialog.getByRole("button", { name: "Utwórz analizę" })).toBeDisabled();
});

test("Plany: uszkodzony PDF — czytelny błąd", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Zly.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nto nie jest pdf\n") });
  await expect(dialog.getByRole("alert")).toContainText(/poprawny PDF|uszkodzony/, { timeout: 30_000 });
});

/** Klik w punkt obrazu (piksele rastra analizy) — przeliczenie przez widok z atrybutów płótna. */
async function clickImage(page: Page, x: number, y: number) {
  const canvas = page.getByTestId("plan-canvas");
  const box = (await canvas.boundingBox())!;
  const [s, tx, ty] = await Promise.all(["data-scale", "data-tx", "data-ty"].map(async (a) => Number(await canvas.getAttribute(a))));
  await page.mouse.click(box.x + tx + x * s, box.y + ty + y * s);
}

/** Arkusz A3 z ramką i rurą; wersja 2 ma dodatkową linię (nowy pion). */
function versionPdf(extraLine: boolean): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a3" });
  doc.setLineWidth(2);
  doc.rect(40, 40, 1110, 760);
  doc.setDrawColor(21, 101, 192);
  doc.line(100, 200, 900, 200);
  if (extraLine) doc.line(600, 200, 600, 600);
  return Buffer.from(doc.output("arraybuffer"));
}

test("Plany (P7): nowa wersja planu, lista wersji, porównanie — kurtyna, nakładka i różnica linii", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await openNew(page);
  await dialog.getByTestId("plan-file").setInputFiles({ name: "Parter.pdf", mimeType: "application/pdf", buffer: versionPdf(false) });
  await expect(dialog.getByAltText("Podgląd planu")).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Utwórz analizę" }).click();
  const editor = page.getByTestId("plan-editor");
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");

  const versions = editor.getByTestId("plan-versions");
  await versions.getByRole("button", { name: "Nowa wersja planu" }).click();
  const next = page.getByTestId("plan-new");
  await expect(next.getByRole("heading", { name: "Nowa wersja: Parter" })).toBeVisible();
  await next.getByTestId("plan-file").setInputFiles({ name: "Parter rev B.pdf", mimeType: "application/pdf", buffer: versionPdf(true) });
  await expect(next.getByAltText("Podgląd planu")).toBeVisible({ timeout: 30_000 });
  await expect(next.getByLabel("Nazwa analizy")).toHaveValue("Parter");
  await next.getByRole("button", { name: "Utwórz analizę" }).click();
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");

  // Wersje 1 i 2 w jednej serii.
  await expect(versions.getByTestId("plan-version-list").getByRole("button")).toHaveText(["v1 · Parter", "v2 · Parter (otwarta)"]);
  await versions.getByLabel("Porównaj z…").selectOption({ label: "v1 · Parter" });
  await expect(page.getByTestId("plan-compare")).toHaveAttribute("data-mode", "curtain");
  await versions.getByRole("radio", { name: "Nakładka", exact: true }).click();
  await expect(page.getByTestId("plan-compare")).toHaveAttribute("data-mode", "overlay");
  // Różnica z wektora: jedna linia dodana w v2, nic nie ubyło.
  await versions.getByRole("radio", { name: "Różnica", exact: true }).click();
  await expect(editor.getByTestId("plan-diff")).toHaveAttribute("data-added", "1", { timeout: 20_000 });
  await expect(editor.getByTestId("plan-diff")).toHaveAttribute("data-removed", "0");
  await expect(versions.getByTestId("plan-compare-diff")).toContainText("dodane 1, usunięte 0");
});
