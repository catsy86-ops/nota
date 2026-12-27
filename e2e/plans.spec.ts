import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { openLearn } from "./helpers";
import { auditPlan } from "./helpers/plans";

// Analizator planów (faza 2): zakładka „Plany” w Pracy (do 2026-11-05 dział /plany; stary adres przekierowuje),
// import zrzutu z walidacją, edytor z zoomem i dopasowaniem, adres `?analiza=`, usunięcie z „Cofnij”.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1280, height: 900 });
});

/** PNG „planu”: białe tło, siatka i kilka kolorowych linii — narysowany w przeglądarce. */
async function planPng(page: Page, w = 1600, h = 900): Promise<Buffer> {
  const b64 = await page.evaluate(([w, h]) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#999"; ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 200) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    ctx.strokeStyle = "#1565c0"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(100, 100); ctx.lineTo(1400, 100); ctx.lineTo(1400, 800); ctx.stroke();
    ctx.fillStyle = "#000"; ctx.font = "28px sans-serif"; ctx.fillText("Ø16 ZW", 600, 90);
    return c.toDataURL("image/png").split(",")[1];
  }, [w, h]);
  return Buffer.from(b64, "base64");
}

test("Plany: import zrzutu, edytor z zoomem, odświeżenie, powrót i usunięcie z „Cofnij”", async ({ page }) => {
  await page.goto("/plany");
  const list = page.getByTestId("plans-list");
  await expect(list.getByText("Nie masz jeszcze analiz")).toBeVisible();
  // Stary adres otwiera Pracę na zakładce „Plany”.
  await expect(page).toHaveURL(/\/praca$/);
  await expect(page.getByRole("tab", { name: "Plany" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "Nowa analiza" }).click();
  const dialog = page.getByTestId("plan-new");
  // Plik, który nie jest obrazem (SVG ze skryptem) — czytelny błąd, nic nie powstaje.
  await dialog.getByTestId("plan-file").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>") });
  await expect(dialog.getByRole("alert")).toContainText("To nie jest obraz PNG, JPG ani WebP");
  await expect(dialog.getByRole("button", { name: "Utwórz analizę" })).toBeDisabled();

  await dialog.getByTestId("plan-file").setInputFiles({ name: "Parter wod-kan.png", mimeType: "image/png", buffer: await planPng(page) });
  await expect(dialog.getByRole("img", { name: "Podgląd planu" })).toBeVisible();
  await expect(dialog.getByText("1600×900 px")).toBeVisible();
  await expect(dialog.getByLabel("Nazwa analizy")).toHaveValue("Parter wod-kan");
  const axe = await new AxeBuilder({ page }).include("[data-testid='plan-new']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations).toEqual([]);
  await dialog.getByRole("button", { name: "Utwórz analizę" }).click();

  const editor = page.getByTestId("plan-editor");
  await expect(editor.getByRole("heading", { name: "Parter wod-kan" })).toBeVisible();
  await expect(page).toHaveURL(/\/praca\?analiza=plan-/);
  const canvas = editor.getByTestId("plan-canvas");
  await expect(canvas).toHaveAttribute("data-scale", /\d/);
  const fitted = Number(await canvas.getAttribute("data-scale"));
  await editor.getByRole("button", { name: "Przybliż" }).click();
  await expect.poll(async () => Number(await canvas.getAttribute("data-scale"))).toBeCloseTo(fitted * 1.25, 3);
  await canvas.focus();
  await page.keyboard.press("-");
  await page.keyboard.press("-");
  await expect.poll(async () => Number(await canvas.getAttribute("data-scale"))).toBeLessThan(fitted);
  await editor.getByRole("button", { name: "Dopasuj do ekranu" }).click();
  await expect.poll(async () => Number(await canvas.getAttribute("data-scale"))).toBeCloseTo(fitted, 3);

  // Odświeżenie zostaje w edytorze (dane z IndexedDB, obraz z magazynu).
  await page.reload();
  await expect(page.getByTestId("plan-editor").getByRole("heading", { name: "Parter wod-kan" })).toBeVisible();
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");

  await page.getByRole("button", { name: "Analizy: wróć do listy" }).click();
  await expect(page).toHaveURL(/\/praca$/);
  await expect(list.getByText("1 analiza")).toBeVisible();
  await expect(list.getByText(/0 tras · bez skali/)).toBeVisible();
  const axeList = await new AxeBuilder({ page }).include("[data-testid='plans-view']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axeList.violations).toEqual([]);

  await list.getByRole("button", { name: "Usuń analizę Parter wod-kan" }).click();
  await expect(list.getByText("Nie masz jeszcze analiz")).toBeVisible();
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(list.getByText("1 analiza")).toBeVisible();
});

test("Plany: zakładka w Pracy (nie ma ich w pasku bocznym), „wstecz” z edytora wraca do listy", async ({ page }) => {
  await page.goto("/");
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByRole("button", { name: "Plany", exact: true })).toHaveCount(0);
  // „Praca” to też nagłówek grupy — pozycja działu jest druga.
  await sidebar.getByRole("button", { name: "Praca", exact: true }).nth(1).click();
  await page.getByRole("tab", { name: "Plany" }).click();
  await expect(page).toHaveURL(/\/praca$/);
  await page.getByRole("button", { name: "Nowa analiza" }).click();
  await page.getByTestId("plan-new").getByTestId("plan-file").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await planPng(page, 400, 300) });
  await page.getByTestId("plan-new").getByRole("button", { name: "Utwórz analizę" }).click();
  await expect(page.getByTestId("plan-editor")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("plans-list")).toBeVisible();
  await expect(page).toHaveURL(/\/praca$/);
});

test("Plany: skrót „g r” otwiera zakładkę Plany w Pracy i zdejmuje parametr zakładki", async ({ page }) => {
  await page.goto("/");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("g");
  await page.keyboard.press("r");
  await expect(page.getByTestId("plans-list")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Plany" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/praca$/);
});

test("Plany (P1): litery narzędzi w edytorze, ale „g r” to skrót przejścia, nie narzędzie „Trasa”", async ({ page }) => {
  await newPlan(page, "Skróty");
  const editor = page.getByTestId("plan-editor");
  await page.keyboard.press("s");
  await expect(editor.getByRole("radio", { name: "Symbol", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("g");
  await page.keyboard.press("r");
  // Przejście do Planów przy otwartej analizie zostawia ją w adresie — liczy się, że „r” nie przełączyło narzędzia.
  await expect(editor.getByRole("radio", { name: "Symbol", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("r");
  await expect(editor.getByRole("radio", { name: "Trasa", exact: true })).toHaveAttribute("aria-checked", "true");
});

/** Kolor podkładu w punkcie obrazu (piksele oryginału): z małego okna 5×5 bierze piksel najbardziej niebieski. */
async function bluestAt(page: Page, x: number, y: number): Promise<[number, number, number]> {
  return page.evaluate(([x, y]) => {
    const cv = document.querySelector<HTMLElement>("[data-testid='plan-canvas']")!;
    const bg = document.querySelector<HTMLCanvasElement>("[data-testid='plan-background']")!;
    const [s, tx, ty] = [cv.dataset.scale, cv.dataset.tx, cv.dataset.ty].map(Number);
    const dpr = bg.width / bg.clientWidth;
    const d = bg.getContext("2d")!.getImageData(Math.round((tx + x * s) * dpr) - 2, Math.round((ty + y * s) * dpr) - 2, 5, 5).data;
    let best: [number, number, number] = [d[0], d[1], d[2]];
    for (let i = 0; i < d.length; i += 4) if (d[i + 2] - d[i] > best[2] - best[0]) best = [d[i], d[i + 1], d[i + 2]];
    return best;
  }, [x, y] as const);
}

test("Plany (P2): podkład na płótnie — piksele planu, ciemny/jasny papier, podwójne kliknięcie, ostre kafle z oryginału", async ({ page }) => {
  // Plan szerszy niż 4096 px: import robi kopię roboczą, a przy powiększeniu ponad nią dochodzą kafle z oryginału.
  await newPlan(page, "Duży", { w: 6000, h: 900 });
  const editor = page.getByTestId("plan-editor");
  const canvas = editor.getByTestId("plan-canvas");
  const bg = page.getByTestId("plan-background");
  await expect(bg).toHaveAttribute("data-ready", "true");

  // Piksele jak w dawnym `<image>`: niebieska rura na y = 100 (po dopasowaniu ~1 px ekranu, więc wygładzona), biała kartka obok.
  const pipe = await bluestAt(page, 700, 100);
  expect(pipe[2] - pipe[0], `rura: ${pipe}`).toBeGreaterThan(40);
  const paper = await bluestAt(page, 300, 500);
  expect(Math.min(...paper), `kartka: ${paper}`).toBeGreaterThan(230);
  expect(Math.max(...paper) - Math.min(...paper), `kartka: ${paper}`).toBeLessThan(8);

  // Ciemny / jasny papier: filtr na podkładzie, zapamiętany po odświeżeniu.
  const invert = editor.getByRole("button", { name: "Odwróć jasność planu" });
  await invert.click();
  await expect(invert).toHaveAttribute("aria-pressed", "true");
  await expect(bg).toHaveCSS("filter", /invert/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Odwróć jasność planu" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Odwróć jasność planu" }).click();
  await expect(page.getByTestId("plan-background")).not.toHaveCSS("filter", /invert/);

  // Podwójne kliknięcie w „Zaznacz” przybliża 2× wokół punktu.
  await expect(canvas).toHaveAttribute("data-scale", /\d/);
  const fitted = Number(await canvas.getAttribute("data-scale"));
  const box = (await canvas.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => Number(await canvas.getAttribute("data-scale"))).toBeCloseTo(fitted * 2, 3);

  // Powiększenie ponad kopię roboczą (4096 z 6000 px): ostre kafle z oryginału, rura dalej na miejscu.
  await expect(page.getByTestId("plan-background")).toHaveAttribute("data-tiles", "0");
  await canvas.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("+");
  await expect.poll(async () => Number(await canvas.getAttribute("data-scale"))).toBeGreaterThan(1);
  await expect.poll(async () => Number(await page.getByTestId("plan-background").getAttribute("data-tiles")), { timeout: 10_000 }).toBeGreaterThan(0);
});

test("Plany: link z ?analiza= otwiera zakładkę, wyjście na inną zakładkę zdejmuje analizę z adresu", async ({ page }) => {
  await newPlan(page, "Link");
  await expect(page).toHaveURL(/\/praca\?analiza=plan-/);
  const url = page.url();
  await page.goto(url);
  await expect(page.getByTestId("plan-editor")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Plany" })).toHaveAttribute("aria-selected", "true");
  await openLearn(page, "Quiz");
  await expect(page).toHaveURL(/\/praca$/);
});

/** Klik w punkt obrazu (piksele oryginału) — przeliczenie przez widok z atrybutów płótna. */
async function clickImage(page: Page, x: number, y: number) {
  const canvas = page.getByTestId("plan-canvas");
  const box = (await canvas.boundingBox())!;
  const [s, tx, ty] = await Promise.all(["data-scale", "data-tx", "data-ty"].map(async (a) => Number(await canvas.getAttribute(a))));
  await page.mouse.click(box.x + tx + x * s, box.y + ty + y * s);
}

async function newPlan(page: Page, name: string, size?: { w: number; h: number }) {
  await page.goto("/plany");
  await page.getByRole("button", { name: "Nowa analiza" }).click();
  const dialog = page.getByTestId("plan-new");
  await dialog.getByTestId("plan-file").setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: await planPng(page, size?.w, size?.h) });
  await dialog.getByRole("button", { name: "Utwórz analizę" }).click();
  await expect(page.getByTestId("plan-canvas")).toHaveAttribute("data-tx", /\d/);
}

test("Plany (faza 3): trasa bez skali w pikselach, kalibracja daje metry, średnica, przeciąganie punktu, usuwanie i „Cofnij”", async ({ page }) => {
  await newPlan(page, "Trasy");
  const editor = page.getByTestId("plan-editor");

  // Trasa 100,100 → 1400,100 → 1400,800 = 1300 + 700 = 2000 px.
  await editor.getByRole("radio", { name: "Trasa", exact: true }).click();
  await clickImage(page, 100, 100);
  await clickImage(page, 1400, 100);
  await clickImage(page, 1400, 800);
  const draftLen = editor.getByTestId("plan-draft-length");
  await expect(draftLen).toHaveText(/^(199\d|200\d) px \(bez skali\)$/);
  await editor.getByRole("button", { name: "Zakończ trasę" }).click();
  const routeLen = editor.getByTestId("plan-route-length");
  await expect(routeLen).toContainText("bez skali");

  // Skala: odcinek 0,0 → 1000,0 to 5 m, więc 2000 px = 10 m.
  await editor.getByRole("radio", { name: "Skala", exact: true }).click();
  await clickImage(page, 0, 450);
  await clickImage(page, 1000, 450);
  await editor.getByLabel("Długość w metrach").fill("5");
  await editor.getByRole("button", { name: "Zapisz skalę" }).click();
  await expect(editor.getByTestId("plan-scale")).toContainText(/1 m = (19\d|20\d)/);

  // Zaznaczenie stuknięciem w trasę, średnica i długość w metrach.
  await clickImage(page, 700, 100);
  await expect(routeLen).toHaveText(/^(9,9\d|10,0\d) m$/);
  await editor.getByLabel("Średnica (mm)").fill("16");
  await editor.getByLabel("Średnica (mm)").press("Enter");
  await expect(editor.getByTestId("plan-routes")).toContainText("Ø16");

  // Przeciągnięcie ostatniego punktu 1400,800 → 1400,450: trasa krótsza o 350 px (1,75 m).
  const canvas = page.getByTestId("plan-canvas");
  const box = (await canvas.boundingBox())!;
  const [s, tx, ty] = await Promise.all(["data-scale", "data-tx", "data-ty"].map(async (a) => Number(await canvas.getAttribute(a))));
  await page.mouse.move(box.x + tx + 1400 * s, box.y + ty + 800 * s);
  await page.mouse.down();
  await page.mouse.move(box.x + tx + 1400 * s, box.y + ty + 600 * s, { steps: 5 });
  await page.mouse.move(box.x + tx + 1400 * s, box.y + ty + 450 * s, { steps: 5 });
  await page.mouse.up();
  await expect(routeLen).toHaveText(/^8,2\d m$/);

  // „Cofnij” z paska (i Ctrl+Z) wraca do poprzedniego przebiegu.
  await editor.getByRole("button", { name: "Cofnij", exact: true }).click();
  await expect(routeLen).toHaveText(/^(9,9\d|10,0\d) m$/);

  await editor.getByRole("button", { name: "Usuń trasę" }).click();
  await expect(editor.getByTestId("plan-routes")).toContainText("Brak tras");
  await page.getByRole("button", { name: "Cofnij" }).last().click();
  await expect(editor.getByTestId("plan-routes")).toContainText("Ø16");

  // Po odświeżeniu: trasa i skala zostają.
  await page.reload();
  await expect(page.getByTestId("plan-routes")).toContainText(/Ø16.*(9,9\d|10,0\d) m/);
  const axe = await new AxeBuilder({ page }).include("[data-testid='plan-editor']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations).toEqual([]);
});

test("Plany (faza 3): trasa z klawiatury — spacja w celowniku, Enter kończy", async ({ page }) => {
  await newPlan(page, "Klawiatura");
  const editor = page.getByTestId("plan-editor");
  await editor.getByRole("radio", { name: "Trasa", exact: true }).click();
  const canvas = page.getByTestId("plan-canvas");
  await canvas.focus();
  await page.keyboard.press(" ");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press(" ");
  await page.keyboard.press("Enter");
  await expect(editor.getByTestId("plan-routes")).toContainText("ZW 1");
});

test.describe("telefon", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("Plany na telefonie: trasa stuknięciami palcem, nazwa analizy widoczna w pasku @mobile", async ({ page }) => {
    await newPlan(page, "Łazienka");
    const editor = page.getByTestId("plan-editor");
    await expect(editor.getByRole("heading", { name: "Łazienka" })).toBeVisible();
    const title = await editor.getByRole("heading", { name: "Łazienka" }).locator("span").first().evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(title, "nazwa analizy nie jest ucięta").toBe(true);
    // Plan końcowy P1: pasek narzędzi i panel mieszczą się w 390 px — bez poziomego przewijania i uciętych etykiet narzędzi.
    const overflow = await editor.evaluate((el) => {
      const cut = [...el.querySelectorAll<HTMLElement>("[role=radio], button")].filter((b) => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent);
      return { wide: el.scrollWidth > el.clientWidth, cut };
    });
    expect(overflow).toEqual({ wide: false, cut: [] });
    const axe = await new AxeBuilder({ page }).include("[data-testid='plan-editor']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    await editor.getByRole("radio", { name: "Trasa", exact: true }).tap();
    const canvas = page.getByTestId("plan-canvas");
    const box = (await canvas.boundingBox())!;
    const [s, tx, ty] = await Promise.all(["data-scale", "data-tx", "data-ty"].map(async (a) => Number(await canvas.getAttribute(a))));
    for (const [x, y] of [[100, 100], [1400, 100]]) await page.touchscreen.tap(box.x + tx + x * s, box.y + ty + y * s);
    await expect(editor.getByTestId("plan-draft-length")).toHaveText(/^1[23]\d\d px \(bez skali\)$/);
    await editor.getByRole("button", { name: "Zakończ trasę" }).tap();
    await expect(editor.getByTestId("plan-route-length")).toBeVisible();
  });
});

test("Plany (faza 4): OCR odczytuje średnice lokalnie — bez żądań na zewnątrz — i podpowiada średnicę trasy", async ({ page }) => {
  test.setTimeout(180_000);
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost:4173") { external.push(url.href); return route.abort(); }
    return route.continue();
  });
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/plany");
  // Plan z wyraźnymi opisami (jak zrzut z DWG FastView): rura i opis „Ø16 ZW” nad nią, „DN 25” dalej.
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1400; c.height = 800;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1400, 800);
    ctx.strokeStyle = "#1565c0"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(100, 200); ctx.lineTo(1200, 200); ctx.stroke();
    ctx.fillStyle = "#000"; ctx.font = "bold 34px Arial";
    ctx.fillText("Ø16 ZW", 520, 170);
    ctx.fillText("DN 25", 900, 600);
    ctx.fillText("Salon", 200, 500);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByRole("button", { name: "Nowa analiza" }).click();
  await page.getByTestId("plan-new").getByTestId("plan-file").setInputFiles({ name: "Opisy.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await page.getByTestId("plan-new").getByRole("button", { name: "Utwórz analizę" }).click();
  await expect(page.getByTestId("plan-canvas")).toHaveAttribute("data-tx", /\d/);

  const editor = page.getByTestId("plan-editor");
  const ocr = editor.getByTestId("plan-ocr");
  await ocr.getByRole("button", { name: "Rozpoznaj opisy" }).click();
  const proposals = editor.getByTestId("plan-ocr-proposals");
  await expect(proposals).toBeVisible({ timeout: 150_000 });
  await expect(proposals).toContainText("Ø16");
  await expect(proposals).toContainText("Ø25");
  // „Salon” nic nie znaczy dla zestawienia — nie jest proponowany.
  await expect(proposals.locator("input[value='Salon']")).toHaveCount(0);
  expect(external, "obraz planu ani silnik nie idą do zewnętrznych usług").toEqual([]);

  await auditPlan(page, "opisy z OCR do sprawdzenia");

  // Zatwierdzenie opisu z Ø16, potem trasa wzdłuż rury dostaje podpowiedź „Przypisz Ø16”.
  await proposals.getByRole("button", { name: /^Zatwierdź „.*16/ }).click();
  await expect(editor.getByTestId("plan-ocr-texts")).toContainText("16");
  await editor.getByRole("radio", { name: "Trasa", exact: true }).click();
  await clickImage(page, 100, 200);
  await clickImage(page, 1200, 200);
  await editor.getByRole("button", { name: "Zakończ trasę" }).click();
  await expect(editor.getByTestId("plan-diameter-suggestions")).toBeVisible();
  await auditPlan(page, "zatwierdzone opisy i podpowiedź średnicy");
  await editor.getByTestId("plan-diameter-suggestions").getByRole("button", { name: "Przypisz Ø16" }).click();
  await expect(editor.getByTestId("plan-routes")).toContainText("Ø16");
});

test("Plany (faza 5): pipeta koloru rury → propozycja trasy bez siatki i tekstu, dodana do weryfikacji", async ({ page }) => {
  await newPlan(page, "Propozycje");
  const editor = page.getByTestId("plan-editor");
  const detect = editor.getByTestId("plan-detect");
  await detect.getByRole("button", { name: "Wskaż kolor rury" }).click();
  await clickImage(page, 700, 100);
  await expect(detect.getByTestId("plan-detect-color")).toHaveAttribute("title", /^#[0-9a-f]{6}$/);
  await detect.getByRole("button", { name: "Szukaj tras" }).click();
  const found = detect.getByTestId("plan-detect-proposals");
  await expect(found).toBeVisible();
  // Jedna rura w kształcie L (siatka #999 i czarny opis odpadają).
  await expect(found.getByRole("listitem")).toHaveCount(1);
  await expect(found).toContainText(/(19[5-9]\d|20[0-4]\d) px/);
  await found.getByRole("button", { name: "Dodaj wszystkie" }).click();
  await expect(editor.getByTestId("plan-routes")).toContainText(/(19[5-9]\d|20[0-4]\d) px/);
  // Dodana z automatyki = do weryfikacji: w panelu trasy „Zatwierdzona” nieodhaczone.
  await editor.getByTestId("plan-routes").getByRole("button").first().click();
  await expect(editor.getByTestId("plan-route-panel").getByRole("checkbox", { name: "Zatwierdzona" })).not.toBeChecked();
});

test("Plany (faza 6): symbol ręczny — postawienie, zaznaczenie, zmiana rodzaju, usunięcie; kolano z załamania trasy", async ({ page }) => {
  await newPlan(page, "Symbole");
  const editor = page.getByTestId("plan-editor");
  await editor.getByRole("radio", { name: "Symbol", exact: true }).click();
  await editor.getByRole("radio", { name: "Punkt poboru" }).click();
  await clickImage(page, 300, 500);
  const symbols = editor.getByTestId("plan-symbols");
  await expect(symbols).toContainText("Punkt poboru");
  await expect(symbols).toContainText("ręczny");

  await editor.getByRole("radio", { name: "Zaznacz", exact: true }).click();
  await clickImage(page, 302, 498);
  const panel = editor.getByTestId("plan-symbol-panel");
  await expect(panel).toContainText("dodany ręcznie");
  await panel.getByLabel("Rodzaj").selectOption({ label: "Zawór" });
  await expect(symbols).toContainText("Zawór");
  await panel.getByRole("button", { name: "Usuń symbol" }).click();
  await expect(symbols).not.toContainText("Zawór");
  await page.getByRole("button", { name: "Cofnij" }).last().click();
  await expect(symbols).toContainText("Zawór");

  // Trasa z jednym załamaniem 90° → jedna propozycja kolana.
  await editor.getByRole("radio", { name: "Trasa", exact: true }).click();
  await clickImage(page, 100, 100);
  await clickImage(page, 1400, 100);
  await clickImage(page, 1400, 800);
  await editor.getByRole("button", { name: "Zakończ trasę" }).click();
  await symbols.getByRole("button", { name: "Zaproponuj kolana i trójniki z tras" }).click();
  const fittings = symbols.getByTestId("plan-fitting-proposals");
  await expect(fittings.getByRole("listitem")).toHaveCount(1);
  await expect(fittings).toContainText("Kolano · ZW");
  await fittings.getByRole("button", { name: "Dodaj wszystkie" }).click();
  await expect(symbols).toContainText(/Kolano · ZW\s*do sprawdzenia/);
});

test("Plany (faza 7): zestawienie — bez skali w px, po kalibracji metry, pozycja ręczna, CSV i braki budowy w Pracy", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now(), kind: "ok", topic: null, text: "Montaż", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await newPlan(page, "Zestawienie");
  const editor = page.getByTestId("plan-editor");
  await editor.getByRole("radio", { name: "Trasa", exact: true }).click();
  await clickImage(page, 100, 100);
  await clickImage(page, 1400, 100);
  await clickImage(page, 1400, 800);
  await editor.getByRole("button", { name: "Zakończ trasę" }).click();
  await editor.getByLabel("Średnica (mm)").fill("16");
  await editor.getByLabel("Średnica (mm)").press("Enter");

  await editor.getByRole("button", { name: "Zestawienie" }).click();
  const materials = editor.getByTestId("plan-materials");
  await expect(materials).toContainText("Plan bez skali");
  await expect(materials.getByTestId("plan-materials-noScale")).toContainText(/Rura ZW Ø16.*(199\d|200\d) px/);
  await expect(materials.getByRole("button", { name: "Do braków" })).toBeDisabled();

  // Skala 1000 px = 5 m → trasa 2000 px = 10 m w sekcji potwierdzonej.
  await editor.getByRole("radio", { name: "Skala", exact: true }).click();
  await expect(materials).toHaveCount(0);
  await clickImage(page, 0, 450);
  await clickImage(page, 1000, 450);
  await editor.getByLabel("Długość w metrach").fill("5");
  await editor.getByRole("button", { name: "Zapisz skalę" }).click();
  await editor.getByRole("button", { name: "Zestawienie" }).click();
  const confirmed = materials.getByTestId("plan-materials-confirmed");
  await expect(confirmed).toContainText(/Rura ZW Ø16.*(9,9\d|10,0\d) m/);
  await confirmed.getByRole("button").first().click();
  await expect(confirmed.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");

  const items = materials.getByTestId("plan-items");
  await items.getByLabel("Opis pozycji").fill("=Zawór kulowy");
  await items.getByLabel("Ilość").fill("3");
  await items.getByRole("button", { name: "Dodaj pozycję" }).click();
  await expect(items).toContainText("=Zawór kulowy");

  // P1 planu rozwoju: ceny jednostkowe, zapas na docinki i suma.
  const costs = materials.getByTestId("plan-costs");
  await expect(costs.getByTestId("plan-costs-total")).toContainText("Bez ceny: 2 pozycje");
  await costs.getByLabel("Cena za metr: Rura ZW Ø16").fill("2");
  await costs.getByLabel("Cena za metr: Rura ZW Ø16").press("Enter");
  await costs.getByLabel("Cena za sztukę: =Zawór kulowy").fill("5,5");
  await costs.getByLabel("Cena za sztukę: =Zawór kulowy").press("Enter");
  await expect(costs.getByTestId("plan-costs-total")).toContainText("Wszystkie pozycje wycenione");
  await expect(costs.getByTestId("plan-costs-total")).toContainText(/Razem (3[56],\d\d) zł/); // ~10 m × 2 zł + 3 × 5,50 zł
  await costs.getByLabel("Zapas na docinki w procentach").fill("10");
  await costs.getByLabel("Zapas na docinki w procentach").press("Enter");
  await expect(costs).toContainText(/Rura ZW Ø16 · (10,9\d|11,0\d) m/);
  await expect(costs.getByTestId("plan-costs-total")).toContainText(/Razem (3[78],\d\d) zł/);

  const [download] = await Promise.all([page.waitForEvent("download"), materials.getByRole("button", { name: "CSV" }).click()]);
  expect(download.suggestedFilename()).toBe("Zestawienie - Zestawienie.csv");
  const csv = await (await import("node:fs/promises")).readFile(await download.path(), "utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toMatch(/Rury — pomiar potwierdzony;Rura ZW Ø16;Zimna woda;16;(9,9\d|10,0\d);m;1 tras/);
  // Opis zaczynający się od „=” nie staje się formułą w Excelu.
  expect(csv).toContain("Pozycje ręczne;'=Zawór kulowy;;;3;szt;ręczne");
  expect(csv).toContain("Koszty;Pozycja;Ilość;Jednostka;Cena jedn. [zł];Wartość [zł]");
  expect(csv).toContain("Koszty;'=Zawór kulowy;3;szt;5,5;16,5");
  expect(csv).toMatch(/Koszty;Razem;;;;3[78],\d+/);

  await materials.getByRole("button", { name: "Do braków" }).click();
  const send = page.getByTestId("plan-send");
  await expect(send.getByLabel("Budowa")).toHaveValue(/.+/);
  await send.getByRole("button", { name: "Dodaj do braków" }).click();
  await expect(page.getByText(/Dodano do braków „Lipowa 5”: 2 pozycji/)).toBeVisible();
});

test("Plany (E9): elektryk rysuje przewód i stawia gniazdo, zestawienie ma metry i sztuki", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.study.trades.v1", JSON.stringify({ on: ["elektryk"], def: "elektryk" })));
  await newPlan(page, "Elektryka");
  const editor = page.getByTestId("plan-editor");
  await editor.getByRole("radio", { name: "Skala", exact: true }).click();
  await clickImage(page, 0, 450);
  await clickImage(page, 1000, 450);
  await editor.getByLabel("Długość w metrach").fill("5");
  await editor.getByRole("button", { name: "Zapisz skalę" }).click();

  await editor.getByRole("radio", { name: "Trasa", exact: true }).click();
  const draft = editor.getByTestId("plan-draft-panel");
  await expect(draft.getByLabel("Instalacja")).toHaveValue("power");
  await expect(draft.getByLabel("Instalacja").getByRole("option", { name: /Zimna woda/ })).toHaveCount(0);
  await draft.getByLabel("Przewód").fill("Przewód YDYp 3×2,5");
  await clickImage(page, 100, 100);
  await clickImage(page, 1100, 100);
  await auditPlan(page, "trasa przewodu");
  await editor.getByRole("button", { name: "Zakończ trasę" }).click();
  await expect(editor.getByTestId("plan-routes")).toContainText("EL 1 · YDYp 3×2,5");
  await expect(editor.getByTestId("plan-route-panel").getByLabel("Średnica (mm)")).toHaveCount(0);

  await editor.getByRole("radio", { name: "Symbol", exact: true }).click();
  await editor.getByRole("radio", { name: "Gniazdo podwójne" }).click();
  await clickImage(page, 300, 500);
  await clickImage(page, 600, 500);
  await expect(editor.locator("[data-symbol='socketDouble']")).toHaveCount(2);
  await auditPlan(page, "symbole elektryczne");

  // Po odświeżeniu rodzaje wracają z zapisu, w którym starsza wersja widzi „Inna”.
  await page.waitForTimeout(500); // czas: zapis dokumentu do IndexedDB nie ma sygnału na ekranie
  await page.reload();
  await expect(editor.locator("[data-symbol='socketDouble']")).toHaveCount(2);
  await editor.getByRole("button", { name: "Zestawienie" }).click();
  const materials = editor.getByTestId("plan-materials");
  await expect(materials.getByRole("heading", { name: "Przewody — pomiar potwierdzony" })).toBeVisible();
  await expect(materials.getByTestId("plan-materials-confirmed")).toContainText(/Przewód YDYp 3×2,5.*(4,9\d|5,0\d) m/);
  await expect(materials).toContainText(/Gniazdo podwójne\s*2 szt\./);
  await expect(materials.getByTestId("plan-cable-note")).toBeVisible();
  await auditPlan(page, "zestawienie przewodów");
});

test("Plany (P5): pinezka → usterka w Dzienniku → „Pokaż na planie”, chmurka, ukrywanie i eksport PNG z kolorem znacznika", async ({ page }) => {
  await newPlan(page, "Usterki");
  const editor = page.getByTestId("plan-editor");
  await editor.getByRole("radio", { name: "Oznacz", exact: true }).click();
  const tool = editor.getByTestId("plan-mark-tool");
  await expect(tool.getByRole("radio", { name: "Pinezka", exact: true })).toHaveAttribute("aria-checked", "true");
  await clickImage(page, 800, 450);
  await expect(editor.getByTestId("plan-marks").locator("[data-mark='pin']")).toHaveCount(1);

  // Zaznaczona pinezka: opis i „Dodaj usterkę” — wpis `problem` otwiera się do uzupełnienia.
  const edit = editor.getByTestId("plan-mark-edit");
  await edit.getByLabel("Opis").fill("przeciek przy pionie");
  await edit.getByLabel("Opis").press("Enter");
  await edit.getByRole("button", { name: "Dodaj usterkę" }).click();
  // PL2: usterka uzupełnia się w panelu, bez wychodzenia z planu; PL1: pinezka pokazuje jej stan.
  const fault = edit.getByTestId("plan-pin-fault");
  await fault.getByLabel("Odpowiedzialny").fill("Marek");
  await fault.getByRole("button", { name: "W naprawie" }).click();
  const pin = editor.getByTestId("plan-marks").locator("[data-mark='pin']");
  await expect(pin).toHaveAttribute("data-state", "fixing");
  await expect(pin).toHaveAttribute("data-mark-color", "warning");
  await fault.getByRole("button", { name: "Naprawione" }).click();
  await expect(pin).toHaveAttribute("data-state", "fixed");
  await editor.getByRole("checkbox", { name: "Ukryj naprawione usterki (1)" }).click();
  await expect(pin).toHaveCount(0);
  await editor.getByRole("checkbox", { name: "Ukryj naprawione usterki (1)" }).click();
  await fault.getByRole("button", { name: "Otwórz ponownie" }).click();
  await fault.getByRole("button", { name: "Do naprawy" }).click();
  await expect(pin).toHaveAttribute("data-mark-color", "danger");

  await edit.getByRole("button", { name: "Otwórz wpis" }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("textbox").first()).toHaveValue(/Usterka na planie „Usterki”: przeciek przy pionie/);

  // Arkusz wpisu otwiera się na zakładce Dziennik; „Pokaż na planie” wraca do analizy z zaznaczoną pinezką.
  await sheet.getByTestId("entry-show-on-plan").click();
  await expect(sheet).toBeHidden();
  await expect(editor.getByTestId("plan-marks").locator("[data-entry='1']")).toHaveCount(1);
  await expect(page.getByTestId("plan-mark-edit")).toContainText("Pinezka");
  await expect(page.getByTestId("plan-pin-journal")).toContainText("Usterka");
  const axeMarks = await new AxeBuilder({ page }).include("[data-testid='plan-editor'] aside").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axeMarks.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Chmurka z dwóch narożników; „Pokaż znaczniki” chowa wszystkie.
  await editor.getByRole("button", { name: "Dopasuj do ekranu" }).click();
  await editor.getByRole("radio", { name: "Oznacz", exact: true }).click();
  await tool.getByRole("radio", { name: "Chmurka", exact: true }).click();
  await clickImage(page, 200, 200);
  await clickImage(page, 500, 400);
  await expect(editor.getByTestId("plan-marks").locator("[data-mark='cloud']")).toHaveCount(1);
  await editor.getByRole("button", { name: "Pokaż znaczniki" }).click();
  await expect(editor.getByTestId("plan-marks")).toHaveCount(0);
  await editor.getByRole("button", { name: "Pokaż znaczniki" }).click();

  // Eksport PNG: arkusz zawiera kolor pinezki (token --destructive).
  await editor.getByRole("radio", { name: "Zaznacz", exact: true }).click();
  const download = page.waitForEvent("download");
  await editor.getByTestId("plan-export").getByRole("button", { name: "PNG" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Usterki.png");
  const b64 = (await import("node:fs")).readFileSync((await file.path())!).toString("base64");
  const found = await page.evaluate(async (data) => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--destructive").trim();
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: "image/png" }));
    const c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext("2d")!;
    x.drawImage(bmp, 0, 0);
    const px = x.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - r) < 12 && Math.abs(px[i + 1] - g) < 12 && Math.abs(px[i + 2] - b) < 12) return true;
    return false;
  }, b64);
  expect(found).toBe(true);
});
