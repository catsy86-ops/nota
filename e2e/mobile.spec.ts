import { test, expect } from "@playwright/test";
import { untilStill } from "./helpers";

// Telefon: pasek boczny jest domyślnie zamknięty, więc wszystko, co żyło
// tylko w nim, było nieosiągalne z dolnej nawigacji.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

test("„Więcej” → Ustawienia otwiera ustawienia przy zamkniętym pasku bocznym @smoke @mobile", async ({ page }) => {
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await page.getByRole("button", { name: "Ustawienia" }).last().click();
  await expect(page.getByRole("dialog", { name: "Ustawienia" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Kopia i dane/ })).toBeVisible();
});

test("Ustawienia na telefonie zajmują cały ekran i nie zmieniają wysokości przy zmianie zakładki @smoke @mobile", async ({ page }) => {
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await page.getByRole("button", { name: "Ustawienia" }).last().click();
  const dialog = page.getByRole("dialog", { name: "Ustawienia" });
  await expect(dialog).toBeVisible();

  const heights: number[] = [];
  for (const tab of ["Wygląd", "Ogólne", "Praca", "Powiadomienia", "Kopia i dane", "Sync"]) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("data-state", "active");
    heights.push(Math.round((await dialog.boundingBox())!.height));
  }
  expect(new Set(heights).size).toBe(1);
  expect(heights[0]).toBe(844);
});

test("na dotyku akcje kafla są schowane za „Więcej opcji” @mobile", async ({ page }) => {
  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await page.getByPlaceholder("Tytuł").fill("Kafel na telefonie");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  const card = page.locator("[data-note-idx]").filter({ hasText: "Kafel na telefonie" });
  await expect(card.getByRole("button", { name: "Przypnij" })).toBeHidden();
  await card.getByRole("button", { name: "Więcej opcji" }).click();
  // Na dotyku „⋯” otwiera arkusz akcji z podpisami, a nie siatkę ikon w kaflu.
  const sheet = page.getByRole("dialog", { name: "Kafel na telefonie" });
  await expect(sheet.getByRole("button", { name: "Przypnij" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Duplikuj" })).toBeVisible();
  await sheet.getByRole("button", { name: "Przypnij" }).click();
  await expect(sheet).toBeHidden();
  await expect(card.getByRole("button", { name: "Przypnij" })).toBeHidden();
});

test("przytrzymanie kafla otwiera menu „⋯”; „Zaznacz” w nim zaczyna zaznaczanie z paskiem zbiorczym @mobile", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "dotyk przez CDP jest tylko w Chromium");
  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await page.getByPlaceholder("Tytuł").fill("Do zaznaczenia");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  const body = page.locator("[data-note-idx]").filter({ hasText: "Do zaznaczenia" }).getByRole("heading", { name: "Do zaznaczenia" });
  const box = (await body.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(650); // czas: długie przytrzymanie kafla otwiera menu „⋯” (Q5.3)
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.getByRole("dialog").getByRole("button", { name: "Zaznacz" }).click();
  await expect(page.getByText(/zaznaczono/)).toBeAttached();
  await expect(page.getByRole("button", { name: "Wyczyść zaznaczenie" })).toBeVisible();
  // Bez otwierania edytora po puszczeniu palca.
  await expect(page.getByRole("dialog", { name: /Edycja notatki/ })).toHaveCount(0);
});

test("po przytrzymaniu i zamknięciu menu „⋯” zwykłe stuknięcie otwiera notatkę @mobile", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "dotyk przez CDP jest tylko w Chromium");
  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await page.getByPlaceholder("Tytuł").fill("Po menu");
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  const body = page.locator("[data-note-idx]").filter({ hasText: "Po menu" }).getByRole("heading", { name: "Po menu" });
  const box = (await body.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(650); // czas: długie przytrzymanie otwiera menu „⋯”
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await body.tap();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
});

test("Przypomnienia mają własną zakładkę w dolnym pasku, Archiwum jest w „Więcej” @mobile", async ({ page }) => {
  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: "Terminy" }).click();
  await expect(page.getByRole("heading", { name: "Terminy", level: 1 })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Terminy" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await page.getByRole("button", { name: "Archiwum" }).last().click();
  await expect(page.getByRole("heading", { name: "Archiwum", level: 1 })).toBeVisible();
});

test("notatka z listą na pełnym ekranie: pozycje zaraz pod tytułem, nie na dole @mobile", async ({ page }) => {
  const title = `E2E-lista ${Date.now()}`;
  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByPlaceholder("Treść notatki...").fill("mleko\nchleb\njajka");
  await page.getByRole("button", { name: "Zamień na listę" }).click();
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();

  await page.getByText(title).click();
  const dialog = page.getByRole("dialog");
  const first = dialog.getByLabel("Odhacz: mleko");
  await expect(first).toBeVisible();
  const box = (await first.boundingBox())!;
  expect(box.y).toBeLessThan(844 / 2);
});

test("„wstecz” zamyka arkusz „Więcej”, a nie zmienia widoku pod nim @smoke @mobile", async ({ page }) => {
  await page.getByRole("navigation").getByRole("button", { name: "Dziś" }).click();
  await expect(page).toHaveURL(/\/dzis$/);
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await expect(page.getByRole("dialog", { name: "Więcej" })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Więcej" })).toBeHidden();
  await expect(page).toHaveURL(/\/dzis$/);

  // Kolejne „wstecz” wraca do poprzedniego widoku, bez wpisów-duchów po arkuszu.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/dzis$/);
});

test("zamknięcie arkusza krzyżykiem nie zostawia dodatkowego wpisu w historii @mobile", async ({ page }) => {
  await page.getByRole("navigation").getByRole("button", { name: "Dziś" }).click();
  await expect(page).toHaveURL(/\/dzis$/);
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await page.getByRole("dialog", { name: "Więcej" }).getByRole("button", { name: "Zamknij" }).click();
  await expect(page.getByRole("dialog", { name: "Więcej" })).toBeHidden();
  await page.goBack();
  await expect(page).not.toHaveURL(/\/dzis$/);
});

test("„wstecz” zapisuje nową notatkę i zamyka edytor, pusta nie powstaje @mobile", async ({ page }) => {
  const cards = page.locator("[data-note-id]");
  const before = await cards.count();
  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await expect(page.getByPlaceholder("Tytuł")).toBeVisible();
  await page.goBack();
  await expect(page.getByPlaceholder("Tytuł")).toBeHidden();
  await expect(cards).toHaveCount(before);

  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await page.getByPlaceholder("Tytuł").fill("Zapisana przez wstecz");
  await page.goBack();
  await expect(page.getByPlaceholder("Tytuł")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Zapisana przez wstecz" })).toBeVisible();
  await expect(page).toHaveURL(/localhost:4173\/?$/);
});

test("arkusz „Więcej” zamyka się przeciągnięciem uchwytu w dół, krótki ruch go nie zamyka @mobile", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "dotyk przez CDP jest tylko w Chromium");
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Więcej" });
  await expect(sheet).toBeVisible();
  const handle = sheet.locator("[data-sheet-handle]");
  // Pozycję mierzymy po wjeździe arkusza — w trakcie animacji uchwyt jest niżej.
  await untilStill(handle);
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const drag = async (dist: number) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dist * i) / 6 }] });
      await page.waitForTimeout(40); // czas: tempo gestu przeciągania arkusza
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await drag(40);
  await untilStill(sheet);
  await expect(sheet).toBeVisible();
  await drag(220);
  await expect(sheet).toBeHidden();
});

test("ponowne stuknięcie „Notatki” i „Więcej → Szukaj” ustawiają kursor w wyszukiwarce @mobile", async ({ page }) => {
  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: "Notatki" }).click();
  await expect(page.getByRole("searchbox", { name: "Szukaj w notatkach" })).toBeFocused();

  await page.getByRole("searchbox", { name: "Szukaj w notatkach" }).blur();
  await nav.getByRole("button", { name: "Dziś" }).click();
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await page.getByRole("dialog", { name: "Więcej" }).getByRole("button", { name: "Szukaj" }).click();
  await expect(page).not.toHaveURL(/\/dzis$/);
  await expect(page.getByRole("searchbox", { name: "Szukaj w notatkach" })).toBeFocused();
});

test.describe("telefon w poziomie", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test("zostaje dolna nawigacja, a panel boczny nie zajmuje 1/3 ekranu", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Nowa notatka" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Więcej(: .+)?$/ })).toBeVisible();
    // Panel jest wysuwany na żądanie, nie stały w układzie.
    await expect(page.getByRole("complementary")).toHaveCount(0);
  });
});

test("dolny pasek chowa się, gdy klawiatura Androida zmniejsza okno przy pisaniu @mobile", async ({ page }) => {
  const nav = page.locator("nav").filter({ has: page.getByRole("button", { name: /^Więcej(: .+)?$/ }) });
  await expect(nav).toBeVisible();
  await page.getByRole("button", { name: "Nowa notatka" }).click();
  await page.getByPlaceholder("Tytuł").focus();
  // `interactive-widget=resizes-content`: klawiatura zmniejsza całe okno.
  await page.setViewportSize({ width: 390, height: 500 });
  await expect(page.locator("html")).toHaveAttribute("data-typing", "");
  await expect(nav).toBeHidden();
  // Klawiatura schowana „wstecz”, pole dalej ma fokus — pasek wraca.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("html")).not.toHaveAttribute("data-typing", "");
  await expect(nav).toBeVisible();
});

test("zwykłe okno na telefonie jest wyśrodkowane z marginesem 1 rem i zaokrąglone (1.3) @smoke @mobile", async ({ page }) => {
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  await page.getByRole("button", { name: "Samouczek" }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog).toBeVisible();
  await untilStill(dialog); // koniec animacji wejścia
  const box = (await dialog.boundingBox())!;
  expect(Math.round(box.x)).toBeGreaterThanOrEqual(16);
  expect(Math.round(390 - box.x - box.width)).toBeGreaterThanOrEqual(16);
  expect(box.y).toBeGreaterThanOrEqual(16);
  expect(box.y + box.height).toBeLessThanOrEqual(844 - 16);
  expect(await dialog.evaluate((el) => parseFloat(getComputedStyle(el).borderBottomLeftRadius))).toBeGreaterThan(0);
});

test("dolny pasek: podpisy 12 px mieszczą się w kolumnach także na 320 px (2.2) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const nav = page.getByRole("navigation");
  for (const name of ["Notatki", "Dziś", "Terminy", "Więcej"]) {
    const btn = nav.getByRole("button", { name, exact: true });
    const { fontSize, overflow } = await btn.evaluate((el) => {
      const label = el.querySelector("span:last-of-type") as HTMLElement;
      const b = el.getBoundingClientRect(), l = label.getBoundingClientRect();
      return { fontSize: getComputedStyle(label).fontSize, overflow: l.left < b.left - 0.5 || l.right > b.right + 0.5 };
    });
    // 12 px przy 320 px: podpis ma `min(0.75rem, 3.75vw)` (plan wyglądu, Faza 2).
    expect(fontSize, name).toBe("12px");
    expect(overflow, `${name} wystaje poza kolumnę`).toBe(false);
  }
});

test("formularz na telefonie to arkusz od dołu z przyklejonym „Zapisz” — także w poziomie (2.5) @mobile", async ({ page }) => {
  for (const vp of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(vp);
    // Pod obciążeniem nawigacja bywa przerwana (ERR_ABORTED) przez trwające jeszcze przejście poprzedniej strony — jedno ponowienie.
    await page.goto("/grafik").catch(() => page.goto("/grafik"));
    await page.getByRole("button", { name: "Cykl", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Cykl zmian" });
    await expect(dialog).toBeVisible();
    await untilStill(dialog); // koniec wjazdu arkusza
    const box = (await dialog.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(vp.height);
    const apply = dialog.getByRole("button", { name: "Nałóż cykl" });
    const b = (await apply.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
    await page.keyboard.press("Escape");
  }
});
