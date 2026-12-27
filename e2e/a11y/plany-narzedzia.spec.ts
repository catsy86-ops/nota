import { test, expect, type Page } from "@playwright/test";
import { seedNotes } from "../helpers";
import { auditPlan, planDxf } from "../helpers/plans";

// Krok 2.22 (C4 planu końcowego): axe na wszystkich narzędziach i panelach edytora Planów. `plany.spec.ts` widzi tylko pustą
// listę. Tu jedna analiza jest otwarta przez cały test, a narzędzia idą po kolei. Stany zależne od prawdziwego OCR i od PDF
// bada axe w `plans.spec.ts` i `plans-pdf.spec.ts`, gdzie te pliki i tak powstają.

// Bez service workera: jego żądań nie przechwyci `page.route`, a silnik OCR ma tu celowo nie dojść.
test.use({ serviceWorkers: "block" });

/** Zrzut planu: rura w kształcie L. Gruba linia, bo na telefonie piksel ekranu to ok. 4 piksele planu. */
async function planPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 900;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1600, 900);
    ctx.strokeStyle = "#1565c0"; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(100, 100); ctx.lineTo(1400, 100); ctx.lineTo(1400, 800); ctx.stroke();
    return c.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

/** Stuknięcie w punkt planu (piksele obrazu), przeliczone przez widok z atrybutów płótna. */
async function tapPlan(page: Page, x: number, y: number) {
  const canvas = page.getByTestId("plan-canvas");
  const box = (await canvas.boundingBox())!;
  const [s, tx, ty] = await Promise.all(["data-scale", "data-tx", "data-ty"].map(async (a) => Number(await canvas.getAttribute(a))));
  await page.mouse.click(box.x + tx + x * s, box.y + ty + y * s);
}

async function openPlans(page: Page, theme: "light" | "dark") {
  await seedNotes(page, []);
  await page.addInitScript((t) => {
    localStorage.setItem("kaczy-theme", t);
    localStorage.setItem("kaczy.motion.v1", "reduced");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (sessionStorage.getItem("study-seeded")) return;
    sessionStorage.setItem("study-seeded", "1");
    // Budowa do okna „Do braków” i wpis do „Połącz z wpisem”.
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now(), kind: "ok", topic: null, text: "Montaż", site: "Lipowa 5", checked: [], images: [] }],
    }));
  }, theme);
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
  await page.goto("/plany");
  await expect(page.getByTestId("plans-list").getByText("Nie masz jeszcze analiz")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Nowa analiza" }).click();
  await expect(page.getByTestId("plan-new")).toBeVisible();
}

async function planReady(page: Page) {
  await expect(page.getByTestId("plan-canvas")).toHaveAttribute("data-tx", /\d/);
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");
}

for (const [size, viewport] of [["390", { width: 390, height: 844 }], ["1440", { width: 1440, height: 900 }]] as const) {
  const phone = size === "390";
  for (const theme of ["light", "dark"] as const) {
    test.describe(`a11y Plany ${size} ${theme}`, () => {
      test.use({ viewport, isMobile: phone, hasTouch: phone });

      test("narzędzia na zrzucie: trasa, skala, symbol, propozycje, pomiar, znaczniki, OCR, zestawienie, wersje", async ({ page }) => {
        test.setTimeout(180_000);
        let failOcr = () => {};
        const ocrHeld = new Promise<void>((resolve) => { failOcr = resolve; });
        await page.route("**/ocr/**", async (route) => { await ocrHeld; await route.fulfill({ status: 503 }); });

        await openPlans(page, theme);
        const dialog = page.getByTestId("plan-new");
        const editor = page.getByTestId("plan-editor");
        const tool = (name: string) => editor.getByRole("radio", { name, exact: true });

        await test.step("okno nowej analizy z błędem pliku", async () => {
          await dialog.getByTestId("plan-file").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") });
          await expect(dialog.getByRole("alert")).toBeVisible();
          await auditPlan(page, "nowa analiza, zły plik", "[data-testid='plan-new']");
        });

        await dialog.getByTestId("plan-file").setInputFiles({ name: "Parter.png", mimeType: "image/png", buffer: await planPng(page) });
        await dialog.getByRole("button", { name: "Utwórz analizę" }).click();
        await planReady(page);

        await test.step("Zaznacz: pusta analiza", async () => {
          const rotate = editor.getByRole("button", { name: "Zamknij podpowiedź" });
          if (phone) await expect(rotate).toBeVisible();
          await auditPlan(page, "Zaznacz, pusta analiza");
          if (phone) await rotate.click();
        });

        await test.step("pasek: ciemny papier, ukryte znaczniki, zmiana nazwy", async () => {
          const invert = editor.getByRole("button", { name: "Odwróć jasność planu" });
          const marks = editor.getByRole("button", { name: "Pokaż znaczniki" });
          await invert.click();
          await marks.click();
          await expect(marks).toHaveAttribute("aria-pressed", "false");
          await editor.getByRole("button", { name: "Zmień nazwę analizy" }).click();
          await expect(editor.getByLabel("Nazwa analizy")).toBeVisible();
          await auditPlan(page, "pasek edytora");
          await editor.getByLabel("Nazwa analizy").press("Enter");
          await expect(editor.getByRole("heading", { name: "Parter" })).toBeVisible();
          await invert.click();
          await marks.click();
          await expect(marks).toHaveAttribute("aria-pressed", "true");
        });

        await test.step("Trasa: rysowanie i zaznaczona trasa", async () => {
          await tool("Trasa").click();
          for (const [x, y] of [[100, 100], [1400, 100], [1400, 800]]) await tapPlan(page, x, y);
          await expect(editor.getByTestId("plan-draft-length")).toBeVisible();
          await auditPlan(page, "Trasa, szkic");
          await editor.getByRole("button", { name: "Zakończ trasę" }).click();
          await expect(editor.getByTestId("plan-route-panel")).toBeVisible();
          // Stuknięty punkt trasy pokazuje „Wstaw punkt obok”; zła średnica pokazuje błąd pola.
          await tapPlan(page, 1400, 100);
          await expect(editor.getByTestId("plan-route-vertex")).toBeVisible();
          await editor.getByLabel("Średnica (mm)").fill("2");
          await expect(editor.getByText("Wpisz średnicę od 6 do 1000 mm.")).toBeVisible();
          await auditPlan(page, "zaznaczona trasa z błędem średnicy");
          await editor.getByLabel("Średnica (mm)").fill("16");
          await editor.getByLabel("Średnica (mm)").press("Enter");
          await expect(editor.getByTestId("plan-routes")).toContainText("Ø16");
        });

        await test.step("Skala", async () => {
          await tool("Skala").click();
          await tapPlan(page, 200, 700);
          await tapPlan(page, 1200, 700);
          await editor.getByLabel("Długość w metrach").fill("0");
          await expect(editor.getByText("Wpisz długość większą od zera, np. 4,20.")).toBeVisible();
          await auditPlan(page, "Skala z błędem długości");
          await editor.getByLabel("Długość w metrach").fill("5");
          await editor.getByRole("button", { name: "Zapisz skalę" }).click();
          await expect(editor.getByTestId("plan-scale")).toContainText("z odcinka 5 m");
        });

        await test.step("Symbol: stawianie, propozycje kolan, zaznaczony symbol", async () => {
          const symbols = editor.getByTestId("plan-symbols");
          await tool("Symbol").click();
          await editor.getByRole("radio", { name: "Punkt poboru" }).click();
          await tapPlan(page, 300, 500);
          await expect(symbols).toContainText("Punkt poboru");
          await symbols.getByRole("button", { name: "Zaproponuj kolana i trójniki z tras" }).click();
          const fittings = symbols.getByTestId("plan-fitting-proposals");
          await expect(fittings).toBeVisible();
          await auditPlan(page, "Symbol z propozycjami kolan");
          await fittings.getByRole("button", { name: "Dodaj wszystkie" }).click();
          await symbols.getByRole("button", { name: /Punkt poboru/ }).click();
          await expect(editor.getByTestId("plan-symbol-panel")).toBeVisible();
          await auditPlan(page, "zaznaczony symbol");
        });

        await test.step("Propozycje tras z koloru", async () => {
          const detect = editor.getByTestId("plan-detect");
          await detect.getByRole("button", { name: "Wskaż kolor rury" }).click();
          await tapPlan(page, 700, 100);
          await expect(detect.getByRole("img", { name: /^Wskazany kolor: #[0-9a-f]{6}$/ })).toBeVisible();
          await detect.getByRole("button", { name: "Szukaj tras" }).click();
          const found = detect.getByTestId("plan-detect-proposals");
          await expect(found).toBeVisible();
          await auditPlan(page, "propozycje tras");
          await found.getByRole("button", { name: "Dodaj wszystkie" }).click();
          await expect(found).toHaveCount(0);
        });

        await test.step("Pomiar: zapisany i kolejny w toku", async () => {
          await tool("Pomiar").click();
          const measure = editor.getByTestId("plan-measure");
          await tapPlan(page, 200, 300);
          await tapPlan(page, 1000, 300);
          await measure.getByRole("button", { name: "Zapisz pomiar" }).click();
          await expect(measure.getByTestId("plan-measure-saved").getByRole("listitem")).toHaveCount(1);
          await tapPlan(page, 200, 600);
          await tapPlan(page, 1000, 600);
          await expect(measure.getByRole("button", { name: "Wyczyść" })).toBeVisible();
          await auditPlan(page, "Pomiar");
        });

        await test.step("Oznacz: tekst, pinezka, usterka", async () => {
          await tool("Oznacz").click();
          const mark = editor.getByTestId("plan-mark-tool");
          const edit = editor.getByTestId("plan-mark-edit");
          await mark.getByRole("radio", { name: "Tekst", exact: true }).click();
          await tapPlan(page, 300, 750);
          await mark.getByRole("textbox", { name: "Tekst", exact: true }).fill("zmiana pionu");
          await auditPlan(page, "Oznacz, wpisywanie tekstu");
          await mark.getByRole("button", { name: "Dodaj tekst" }).click();
          await expect(edit).toBeVisible();

          await mark.getByRole("radio", { name: "Pinezka", exact: true }).click();
          await tapPlan(page, 800, 450);
          await expect(edit.getByRole("heading", { name: "Pinezka" })).toBeVisible();
          await edit.getByRole("button", { name: "Połącz z wpisem" }).click();
          await expect(edit.getByLabel("Połącz z wpisem")).toBeVisible();
          await auditPlan(page, "pinezka bez wpisu");
          await edit.getByRole("button", { name: "Dodaj usterkę" }).click();
          const fault = edit.getByTestId("plan-pin-fault");
          await expect(fault.getByLabel("Odpowiedzialny")).toBeVisible();
          await auditPlan(page, "pinezka z usterką");
          await fault.getByRole("button", { name: "Naprawione" }).click();
          await expect(editor.getByRole("checkbox", { name: "Ukryj naprawione usterki (1)" })).toBeVisible();
          await auditPlan(page, "pinezka z naprawioną usterką");
        });

        await test.step("OCR: w toku i błąd pobrania silnika", async () => {
          await tool("Zaznacz").click();
          const ocr = editor.getByTestId("plan-ocr");
          await ocr.getByRole("button", { name: "Rozpoznaj opisy" }).click();
          await expect(ocr.getByRole("progressbar")).toBeVisible();
          await auditPlan(page, "OCR w toku");
          failOcr();
          await expect(ocr.getByRole("alert")).toBeVisible();
          await auditPlan(page, "OCR, błąd");
        });

        await test.step("Zestawienie i okno „Do braków”", async () => {
          await editor.getByRole("button", { name: "Zestawienie" }).click();
          const materials = editor.getByTestId("plan-materials");
          await materials.getByLabel("Opis pozycji").fill("Zawór kulowy");
          await materials.getByLabel("Ilość").fill("3");
          await materials.getByRole("button", { name: "Dodaj pozycję" }).click();
          await expect(materials.getByTestId("plan-costs")).toContainText("Zawór kulowy");
          // Wiersz wciśnięty (podświetla trasy na planie) i grupa tras do weryfikacji z propozycji.
          await materials.getByTestId("plan-materials-confirmed").getByRole("button").first().click();
          await expect(materials.getByTestId("plan-materials-unverified")).toBeVisible();
          await auditPlan(page, "Zestawienie");
          await materials.getByRole("button", { name: "Do braków" }).click();
          const send = page.getByTestId("plan-send");
          await expect(send.getByLabel("Budowa")).toHaveValue(/.+/);
          await auditPlan(page, "Do braków budowy", "[data-testid='plan-send']");
          await send.getByRole("button", { name: "Anuluj" }).click();
          await expect(send).toHaveCount(0);
        });

        await test.step("Nowa wersja i porównanie", async () => {
          await tool("Zaznacz").click();
          await editor.getByRole("button", { name: "Nowa wersja planu" }).click();
          await dialog.getByTestId("plan-file").setInputFiles({ name: "Parter B.png", mimeType: "image/png", buffer: await planPng(page) });
          await expect(dialog.getByRole("img", { name: "Podgląd planu" })).toBeVisible();
          await expect(dialog.getByRole("checkbox", { name: /Skopiuj znaczniki i pinezki/ })).toBeVisible();
          await auditPlan(page, "nowa wersja planu", "[data-testid='plan-new']");
          await dialog.getByRole("button", { name: "Utwórz analizę" }).click();
          const versions = editor.getByTestId("plan-versions");
          await expect(versions.getByTestId("plan-version-list").getByRole("button")).toHaveCount(2);
          await planReady(page);
          await versions.getByLabel("Porównaj z…").selectOption({ label: "v1 · Parter" });
          await expect(versions.getByRole("slider", { name: "Położenie kurtyny" })).toBeVisible();
          await auditPlan(page, "porównanie, kurtyna");
          await versions.getByRole("radio", { name: "Różnica", exact: true }).click();
          await expect(versions.getByTestId("plan-compare-diff")).toBeVisible();
          await auditPlan(page, "porównanie, różnica");
          await versions.getByRole("button", { name: "Wyrównaj ręcznie" }).click();
          await expect(versions.getByRole("button", { name: "Anuluj wyrównanie" })).toBeVisible();
          await auditPlan(page, "porównanie, ręczne wyrównanie");
        });
      });

      test("narzędzia DXF: warstwy, „Z rysunku”, szukanie, lista analiz", async ({ page }) => {
        test.setTimeout(120_000);
        await openPlans(page, theme);
        const dialog = page.getByTestId("plan-new");
        const editor = page.getByTestId("plan-editor");
        // Od 8 warstw panel ma pole szukania.
        await dialog.getByTestId("plan-file").setInputFiles({ name: "Rzut.dxf", mimeType: "application/octet-stream", buffer: planDxf(["CWU", "CO", "GAZ", "OPISY", "WYMIARY"]) });
        await expect(dialog.getByText("DXF · warstwy: 8")).toBeVisible({ timeout: 30_000 });
        await auditPlan(page, "nowa analiza z DXF", "[data-testid='plan-new']");
        await dialog.getByRole("button", { name: "Utwórz analizę" }).click();
        await planReady(page);

        await test.step("warstwy, bloki, szukanie i trasa z warstwy", async () => {
          await expect(editor.getByTestId("plan-layers").getByRole("searchbox", { name: "Szukaj warstwy" })).toBeVisible();
          const tools = editor.getByTestId("plan-drawing-tools");
          await tools.getByLabel("Symbol dla bloku ZAWOR").selectOption("valve");
          await expect(tools.getByRole("button", { name: "Wstaw symbole (3)" })).toBeEnabled();
          await tools.getByRole("button", { name: "Utwórz trasy z warstwy" }).click();
          await editor.getByTestId("plan-routes").getByRole("button").first().click();
          await expect(editor.getByTestId("plan-route-panel")).toBeVisible();
          const search = editor.getByTestId("plan-search");
          await search.getByRole("searchbox", { name: "Szukaj na planie" }).fill("ø25");
          await search.getByRole("button", { name: /25 ZW/ }).click();
          await expect(search.locator("[aria-current='true']")).toHaveCount(1);
          await auditPlan(page, "DXF: warstwy, Z rysunku, szukanie");
        });

        await test.step("lista z analizą", async () => {
          await editor.getByRole("button", { name: "Analizy: wróć do listy" }).click();
          await expect(page.getByTestId("plans-list").getByText("1 analiza")).toBeVisible();
          await auditPlan(page, "lista analiz", "[data-testid='plans-view']");
        });
      });
    });
  }
}
