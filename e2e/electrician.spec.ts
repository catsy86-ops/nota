import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { inCard, openHandover, openSection, undoIn, untilOpaque, skipCompanyQuestion } from "./helpers";

// Branże w Pracy (plan branż 2026-12-24, B2 i B4): włączenie elektryka w Ustawieniach, jego budowa od założenia po
// protokół i to, czego przy jednej branży nie widać. Budowa elektryka nie pokazuje żadnego hydraulicznego słowa.
test.use({ isMobile: true, hasTouch: true, actionTimeout: 10_000 });

const TRADES = "kaczy.study.trades.v1";
const PLUMBING = /kształt|\brur[aąęy]?\b|podejści|szczelnoś|hydraul|kanaliz|wod-kan|biały montaż|syfon/i;

async function start(page: Page, trades?: { on: string[]; def: string }) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(([key, value]) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (value && !localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [TRADES, trades ? JSON.stringify(trades) : ""] as const);
}

const noPlumbing = async (el: Locator, where: string) => expect((await el.innerText()).match(PLUMBING)?.[0], where).toBeUndefined();

/** Budowa hydraulika z jednym wpisem i ekran „Budowa” na start — stąd zaczyna przełączanie branż. */
async function startOnSite(page: Page) {
  await start(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.tab.v1", "site");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ journal: [{ id: "a", at: Date.now() - 86_400_000, kind: "ok", topic: null, text: "Piony", site: "Lipowa 5", checked: [], images: [] }] }));
  });
}

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const switchTo = async (page: Page, name: string) => {
  await page.getByTestId("trade-switch").click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByTestId("trade-switch")).toHaveAccessibleName(`Branża: ${name}`);
};

test("przełącznik obok tytułu: elektryk od zera, nowa budowa, powrót i „Cofnij” @mobile", async ({ page }) => {
  await startOnSite(page);
  await page.goto("/praca");
  const trade = page.getByTestId("trade-switch");
  await expect(trade).toHaveAccessibleName("Branża: Hydraulik");
  await expect(page.getByTestId("site-home-card")).toContainText("Lipowa 5");

  // Elektryk nie był nigdzie włączany: przełącznik robi to sam, a „Cofnij” oddaje i budowę, i ustawienie.
  await switchTo(page, "Elektryk");
  await expect(page.getByTestId("site-home-empty")).toContainText("Elektryk: nie masz jeszcze budowy");
  await undoIn(page, "Branża: Elektryk").click();
  await expect(trade).toHaveAccessibleName("Branża: Hydraulik");
  await expect(page.getByTestId("site-home-card")).toContainText("Lipowa 5");
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), TRADES)).toEqual({ on: ["hydraulik"], def: "hydraulik" });

  await switchTo(page, "Elektryk");
  await page.getByTestId("site-home-new").click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await expect(dialog.getByRole("group", { name: "Branża" }).getByRole("button", { name: "Elektryk" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  await expect(page.getByTestId("site-home-card")).toContainText("Klonowa 3");
  await expect(page.getByTestId("site-home-stage")).toContainText("Trasowanie");

  // Wybór budowy przełącza branżę, a wybór branży budowę — nagłówek i ekran nie mogą się rozjechać.
  const pills = page.getByRole("group", { name: "Budowa", exact: true });
  await pills.getByRole("button", { name: /Lipowa 5/ }).click();
  await expect(trade).toHaveAccessibleName("Branża: Hydraulik");
  await switchTo(page, "Elektryk");
  await expect(pills.getByRole("button", { name: "Elektryk: Klonowa 3" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(trade).toHaveAccessibleName("Branża: Elektryk");
  await expect(page.getByTestId("site-home-card")).toContainText("Klonowa 3");
});

test("przełącznik: zmiana branży budowy z pustego ekranu i z menu, skrót do Ustawień @mobile", async ({ page }) => {
  await startOnSite(page);
  await page.goto("/praca");
  await switchTo(page, "Elektryk");
  await page.getByTestId("site-home-retrade").click();
  await expect(page.getByTestId("site-home-card")).toContainText("Lipowa 5");
  await expect(page.getByTestId("site-home-stage")).toContainText("Trasowanie");
  await expect(page.getByTestId("trade-switch")).toHaveAccessibleName("Branża: Elektryk");

  // Z otwartego Dziennika karta też ma się otworzyć: sama zmiana adresu niczego w nim nie uruchamia.
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.getByTestId("study-journal")).toBeVisible();
  await page.getByTestId("trade-switch").click();
  await page.getByRole("menuitem", { name: "Zmień branżę budowy „Lipowa 5”" }).click();
  const card = page.getByTestId("site-card");
  await expect(card.getByTestId("site-trade").getByRole("button", { name: "Elektryk" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);

  await page.getByTestId("trade-switch").click();
  await page.getByRole("menuitem", { name: "Ustawienia branż" }).click();
  await expect(page.getByTestId("trade-default")).toHaveValue("elektryk");
  await expect(page.getByTestId("trade-default")).toBeInViewport();
});

test("ustawienia: włączenie, bieżąca, ostatniej nie da się wyłączyć, „Cofnij” @mobile", async ({ page }) => {
  await start(page);
  await page.goto("/?settings=praca");
  const plumber = page.getByRole("switch", { name: "Hydraulik" });
  const electrician = page.getByRole("switch", { name: "Elektryk" });
  await expect(plumber).toBeChecked();
  await expect(plumber).toBeDisabled();
  await expect(electrician).not.toBeChecked();
  await expect(page.getByTestId("trade-default")).toHaveCount(0);

  await electrician.click();
  await expect(plumber).toBeEnabled();
  await page.getByTestId("trade-default").selectOption("elektryk");
  await plumber.click();
  await expect(plumber).not.toBeChecked();
  await expect(electrician).toBeDisabled();
  await page.getByRole("button", { name: "Cofnij", exact: true }).click();
  await expect(plumber).toBeChecked();
  await expect(page.getByTestId("trade-default")).toHaveValue("elektryk");
});

test("dzień elektryka: nowa budowa, etap, punkty, osprzęt, raport i protokół bez słów hydraulika @mobile", async ({ page }) => {
  test.setTimeout(90_000);
  // Sam elektryk: przy dwóch branżach słowa hydraulika są tam, gdzie mają być — w wyborze branży i etapach do dołożenia.
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByTestId("study-journal").getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa", { exact: false }).first().fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();

  const card = page.getByTestId("site-card");
  const stage = (await inCard(card, "site-stages")).getByRole("checkbox", { name: /Trasowanie/ });
  await stage.click();
  await expect(stage).toHaveAttribute("aria-checked", "true");

  const points = await inCard(card, "site-points");
  await points.getByRole("group", { name: "Pomieszczenie z szablonu" }).getByRole("button", { name: /Pokój/ }).click();
  await expect(points.getByTestId("site-room")).toHaveCount(1);
  await expect(points.getByTestId("site-point").first()).toContainText(/Gniazdo|Oświetlenie|Włącznik/);
  await expect(card.getByText(/próba|podejście/i)).toHaveCount(0);

  for (const name of ["Dziś", "Materiał", "Punkty", "Pieniądze"] as const) {
    await openSection(card, name);
    await noPlumbing(card, `karta: ${name}`);
  }

  // Protokół odbioru: tytuł branży, bez pustej sekcji prób szczelności.
  const handover = await openHandover(card);
  await noPlumbing(handover, "okno protokołu odbioru");
  await page.keyboard.press("Escape");
  await expect(handover).toHaveCount(0);

  // Wpis z budowy elektryka: osprzęt i przewody zamiast kształtek i rur, bez próby i tematu Nauki.
  await openSection(card, "Dziś");
  await card.getByTestId("site-thumb-bar").getByRole("button", { name: "Wpis tutaj" }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  const pills = sheet.getByRole("group", { name: "Dodaj do wpisu" });
  await expect(pills.getByRole("button", { name: "+ Osprzęt" })).toBeVisible();
  await expect(pills.getByRole("button", { name: "+ Przewody" })).toBeVisible();
  await expect(pills.getByRole("button", { name: "+ Próba" })).toHaveCount(0);
  await noPlumbing(sheet, "arkusz wpisu");
});

test("dwie branże: wybór w nowej budowie, etapy drugiej branży, zmiana w karcie z „Cofnij” @mobile", async ({ page }) => {
  await start(page, { on: ["hydraulik", "elektryk"], def: "hydraulik" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  const choice = dialog.getByRole("group", { name: "Branża" });
  await expect(choice.getByRole("button", { name: "Hydraulik" })).toHaveAttribute("aria-pressed", "true");
  await choice.getByRole("button", { name: "Elektryk" }).click();
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();

  const card = page.getByTestId("site-card");
  await expect(card).toContainText("Elektryk");
  const stages = await inCard(card, "site-stages");
  await expect(stages.getByRole("checkbox")).toHaveCount(8);
  await stages.getByRole("button", { name: /Hydraulik/ }).click();
  await expect(stages.getByRole("checkbox", { name: /Kanalizacja podposadzkowa/ })).toBeVisible();

  await openSection(card, "Papiery");
  const trade = card.getByTestId("site-trade");
  await trade.getByRole("button", { name: "Hydraulik" }).click();
  await expect(trade.getByRole("button", { name: "Hydraulik" })).toHaveAttribute("aria-pressed", "true");
  await undoIn(page, "Branża budowy").click();
  await expect(trade.getByRole("button", { name: "Elektryk" })).toHaveAttribute("aria-pressed", "true");
});

test("pomiary: obwód, wynik, zła liczba, PDF; u hydraulika panelu nie ma @mobile", async ({ page }) => {
  await skipCompanyQuestion(page);
  await start(page, { on: ["hydraulik", "elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  const card = page.getByTestId("site-card");
  const panel = await inCard(card, "site-measure");
  await expect(panel.getByTestId("site-measure-notice")).toContainText("nie ocenia");
  await panel.getByLabel("Nazwa nowego obwodu").fill("Gniazda kuchnia");
  await panel.getByRole("button", { name: "Dodaj", exact: true }).click();
  const row = panel.getByTestId("measure-circuit");
  await row.getByRole("button", { expanded: false }).first().click();
  await row.getByLabel(/Pętla zwarcia/).fill("abc");
  await row.getByLabel(/Izolacja/).first().fill(">500");
  await expect(row.getByText("Wpisz liczbę, np. 0,35")).toBeVisible();
  await row.getByLabel(/Pętla zwarcia/).fill("0,42");
  await row.getByLabel("Uwagi").click();
  await row.getByTestId("meter-photo-input").setInputFiles({ name: "miernik.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await expect(row.getByRole("button", { name: "Pokaż zdjęcie miernika: Gniazda kuchnia" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Zrób nowe" })).toBeEnabled();
  await panel.getByRole("group", { name: "Układ sieci" }).getByRole("button", { name: "TN-S", exact: true }).click();
  await panel.getByRole("group", { name: "Napięcie próby izolacji" }).getByRole("button", { name: "500 V" }).click();
  await panel.getByRole("group", { name: "Wynik oględzin" }).getByRole("button", { name: "Pozytywny" }).click();
  await panel.scrollIntoViewIfNeeded();
  if (process.env.SHOT_DIR) await panel.screenshot({ path: `${process.env.SHOT_DIR}/e4.png` });
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).include('[data-testid="site-measure"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  await row.getByRole("button", { expanded: true }).first().click();
  await expect(row).toContainText(">500 MΩ");
  await expect(row).toContainText("0,42 Ω");
  await expect(row).toContainText("zdjęcie miernika");
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Zapisz PDF" }).click();
  if (process.env.SHOT_DIR) await (await download).saveAs(`${process.env.SHOT_DIR}/e4.pdf`);
  // WebKit zamienia spacje w nazwie na „_”.
  expect((await download).suggestedFilename().replace(/_/g, " ")).toMatch(/pomiar.*Klonowa 3.*\.pdf$/i);

  // Po zmianie branży wpisane wyniki zostają widoczne; pusty panel u hydraulika się nie pokazuje.
  await openSection(card, "Papiery");
  await card.getByTestId("site-trade").getByRole("button", { name: "Hydraulik" }).click();
  await openSection(card, "Punkty");
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Opcje obwodu: Gniazda kuchnia" }).click();
  await page.getByRole("menuitem", { name: "Usuń obwód" }).click();
  await expect(panel).toHaveCount(0);
});

test("następny przegląd: termin po podpisie, nowy protokół z tych samych obwodów i „Cofnij” @mobile", async ({ page }) => {
  await skipCompanyQuestion(page);
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 5");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  const panel = await inCard(page.getByTestId("site-card"), "site-measure");
  await panel.getByLabel("Nazwa nowego obwodu").fill("Gniazda kuchnia");
  await panel.getByRole("button", { name: "Dodaj", exact: true }).click();
  const row = panel.getByTestId("measure-circuit");
  await row.getByRole("button", { expanded: false }).first().click();
  await row.getByLabel(/Pętla zwarcia/).fill("0,42");
  await row.getByRole("button", { expanded: true }).first().click();
  await panel.getByLabel("Data pomiarów").fill("2026-12-27");
  await expect(panel.getByTestId("next-inspection")).toHaveCount(0);

  await panel.getByRole("button", { name: "Podpisz" }).click();
  const signing = page.getByTestId("measure-signature");
  await untilOpaque(signing);
  const pad = signing.getByLabel(/Pole podpisu/);
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + box.height / 3, { steps: 6 });
  await page.mouse.up();
  await signing.getByRole("button", { name: "Zapisz podpis" }).click();

  const next = panel.getByTestId("next-inspection");
  await expect(next.getByLabel("Termin przeglądu")).toHaveValue("2031-12-27");
  await next.getByRole("button", { name: "Dodaj przegląd" }).click();
  await expect(next.getByTestId("next-inspection-state")).toContainText("27.12.2031");
  expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include('[data-testid="next-inspection"]').analyze()).violations.map((v) => v.id)).toEqual([]);

  await next.getByRole("button", { name: "Zrób nowy protokół z tych samych obwodów" }).click();
  const confirm = page.getByTestId("new-protocol");
  const download = page.waitForEvent("download");
  await confirm.getByRole("button", { name: "Zapisz PDF" }).click();
  await download;
  await confirm.getByRole("button", { name: "Zrób nowy protokół" }).click();
  await expect(row).toContainText("bez wyników");
  await expect(next).toHaveCount(0);
  await undoIn(page, "Nowy protokół jest gotowy").click();
  await expect(row).toContainText("0,42 Ω");
  await expect(next).toBeVisible();
});

test("rozdzielnica: obwody z punktów, RCD, kolejność palcem, wpisywanie po kolei i opis do druku @mobile", async ({ page }, info) => {
  test.setTimeout(90_000);
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  const card = page.getByTestId("site-card");
  const points = await inCard(card, "site-points");
  await points.getByRole("group", { name: "Pomieszczenie z szablonu" }).getByRole("button", { name: /Kuchnia/ }).click();
  await points.getByLabel("Dodaj punkt: Kuchnia").selectOption({ label: "Ładowarka auta" });

  const panel = card.getByTestId("site-measure");
  await panel.getByRole("button", { name: "Utwórz z punktów: 4 obwody" }).click();
  const rows = panel.getByTestId("measure-circuit");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "Gniazda Kuchnia" }).getByTestId("circuit-points")).toHaveText("Kuchnia: Gniazdo ×2, Gniazdo podwójne");
  // Punkt da się przepiąć przy samym punkcie.
  const wire = points.getByLabel("Ładowarka auta: obwód");
  await expect(wire.locator("option:checked")).toHaveText(/Ładowarka auta Kuchnia/);

  const first = rows.first();
  await first.getByRole("button", { expanded: false }).first().click();
  await first.getByLabel("Zabezpieczenie").fill("B16 3P");
  await first.getByLabel("Przewód").fill("YDYp 5×2,5");
  await first.getByLabel("Wyłącznik RCD").fill("RCD 1");
  await first.getByLabel("Typ RCD").selectOption("A");
  const axe = async () => expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include('[data-testid="site-measure"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  await axe();
  await first.getByRole("button", { expanded: true }).first().click();
  await expect(first).toContainText("RCD 1 · typ A");

  // Pierwszy obwód przeciągnięty za uchwyt pod drugi.
  const names = () => rows.evaluateAll((els) => els.map((e) => e.querySelector("button[aria-expanded]")!.textContent!.replace(/^\d+\./, "").slice(0, 8)));
  const before = await names();
  const handle = first.getByTestId("circuit-handle");
  await handle.scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!, to = (await rows.nth(1).boundingBox())!;
  expect(Math.min(from.width, from.height)).toBeGreaterThanOrEqual(44);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  // O jeden wiersz: dalej środek przeciąganego wypadłby już przy trzecim obwodzie.
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + (to.y - from.y), { steps: 12 });
  // Puszczenie dopiero, gdy drugi wiersz ustąpił miejsca: WebKit rysuje listę z opóźnieniem względem zdarzeń myszy.
  await expect.poll(async () => (await rows.nth(1).boundingBox())!.y).toBeLessThan(to.y - 10);
  await page.mouse.up();
  await expect.poll(names).toEqual([before[1], before[0], before[2], before[3]]);
  for (const scheme of ["light", "dark"] as const) {
    await page.evaluate((s) => document.documentElement.classList.toggle("dark", s === "dark"), scheme);
    await panel.screenshot({ path: info.outputPath(`rozdzielnica-${scheme}.png`) });
  }

  await panel.getByRole("button", { name: "Wpisuj po kolei" }).click();
  const seq = panel.getByTestId("measure-sequence");
  await seq.getByRole("button", { name: /^Pętla zwarcia/ }).click();
  await seq.locator("input").first().fill("0,42");
  await page.keyboard.press("Enter");
  await expect(seq.locator("input").nth(1)).toBeFocused();
  await expect(panel.getByTestId("site-measure-progress")).toHaveText("Zmierzone 1 z 4");
  await axe();
  await seq.screenshot({ path: info.outputPath("po-kolei.png") });

  for (const [item, file] of [["Lista na drzwiczki, A5", "Opis rozdzielnicy"], ["Lista na drzwiczki, A4", "Opis rozdzielnicy"], ["Paski etykiet pod aparaty", "Etykiety rozdzielnicy"]] as const) {
    await panel.getByRole("button", { name: "Opis rozdzielnicy" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: item }).click();
    const got = await download;
    expect(got.suggestedFilename().replace(/_/g, " ")).toBe(`${file} - Klonowa 3.pdf`);
    await got.saveAs(info.outputPath(`${item}.pdf`));
  }
  // Nic nie wychodzi poza ekran telefonu.
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("samouczek „Jak przełączać branże”: z Ustawień i z przewodnika po Pracy @mobile", async ({ page }) => {
  await start(page);
  await page.goto("/?settings=praca");
  await page.getByTestId("trade-guide-open").click();
  const guide = page.getByTestId("trade-guide");
  for (const title of ["Przełącz obok tytułu", "Branża nowej budowy", "Zmiana branży budowy", "Dwie branże na jednej budowie"]) {
    await expect(guide.getByRole("heading", { name: title })).toBeVisible();
    await guide.getByRole("button", { name: "Dalej" }).click();
  }
  await expect(guide.getByRole("heading", { name: "Jedna branża, bez pytań" })).toBeVisible();
  await guide.getByRole("button", { name: "Rozumiem" }).click();
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Elektryk" })).toBeVisible();

  await page.goto("/praca");
  await expect(page.getByTestId("study-journal")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("kaczy:guide", { detail: "work" })));
  const work = page.getByTestId("work-guide");
  await work.getByRole("button", { name: /^Karta 5:/ }).click();
  await work.getByRole("button", { name: "Jak przełączać branże" }).click();
  await expect(work).toHaveCount(0);
  await expect(guide.getByRole("heading", { name: "Przełącz obok tytułu" })).toBeVisible();
});

test("jedna branża: nikt o nią nie pyta, a bez hydraulika nie ma Nauki i wysokości podejść @mobile", async ({ page }) => {
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await expect(page.getByTestId("study-journal")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Budowa" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Nauka" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Wysokości" })).toHaveCount(0);
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("new-site-trade")).toHaveCount(0);
  await noPlumbing(dialog, "okno nowej budowy");
});

for (const theme of ["light", "dark"] as const) {
  test(`dostępność: Branże w Ustawieniach i wybór w nowej budowie (${theme}) @mobile`, async ({ page }) => {
    await start(page, { on: ["hydraulik", "elektryk"], def: "elektryk" });
    await page.addInitScript((t) => localStorage.setItem("kaczy-theme", t), theme);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/?settings=praca");
    await page.getByTestId("trade-default").scrollIntoViewIfNeeded();
    // Samo okno: ekran Notatek za nim dopiero się pojawia i axe liczyłby kontrast półprzezroczystego tekstu.
    await untilOpaque(page.getByRole("dialog"));
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include('[role="dialog"]').analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.goto("/praca");
    await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
    await expect(page.getByTestId("new-site-trade")).toBeVisible();
    await untilOpaque(page.getByRole("dialog"));
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include('[role="dialog"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  });

  test(`dostępność: przełącznik branży i ekran branży bez budowy (${theme}) @mobile`, async ({ page }) => {
    await startOnSite(page);
    await page.addInitScript((t) => localStorage.setItem("kaczy-theme", t), theme);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/praca");
    await page.getByTestId("trade-switch").click();
    await untilOpaque(page.getByTestId("trade-menu"));
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include('[data-testid="trade-menu"]').analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.getByRole("menuitemradio", { name: /^Elektryk/ }).click();
    // Zamykane menu jeszcze przez chwilę ukrywa resztę strony przed czytnikiem (`aria-hidden`), a fokus wraca już na przycisk.
    await expect(page.getByTestId("trade-menu")).toHaveCount(0);
    await untilOpaque(page.getByTestId("site-home-empty"));
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include('[data-page-head]').include('[data-testid="site-home-empty"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  });
}

test.describe("komputer", () => {
  test.use({ isMobile: false, hasTouch: false });

  test("przełącznik z klawiatury oddaje fokus przyciskowi, a paleta zmienia branżę i otwiera kartę przy otwartym Dzienniku", async ({ page }) => {
    await startOnSite(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/praca");
    const trade = page.getByTestId("trade-switch");
    await trade.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitemradio", { name: /^Hydraulik/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitemradio", { name: /^Elektryk/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trade).toHaveAccessibleName("Branża: Elektryk");
    await expect(trade).toBeFocused();
    // Wysokości podejść są hydrauliczne, więc idą za branżą.
    await expect(page.getByRole("button", { name: "Wysokości" })).toHaveCount(0);

    await page.goto("/");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox").first().fill("Branża: Hydraulik");
    await page.getByRole("option", { name: "Branża: Hydraulik" }).click();
    await expect(page).toHaveURL(/\/praca/);
    await expect(trade).toHaveAccessibleName("Branża: Hydraulik");
    await expect(page.getByRole("button", { name: "Wysokości" })).toBeVisible();

    await page.getByRole("tab", { name: "Dziennik" }).click();
    await expect(page.getByTestId("study-journal")).toBeVisible();
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox").first().fill("Lipowa");
    await page.getByRole("option", { name: /Lipowa 5/ }).first().click();
    await expect(page.getByTestId("site-card")).toContainText("Lipowa 5");
  });
});

test("materiał z punktów: przewód z obwodu w szacunku @mobile", async ({ page }) => {
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  const card = page.getByTestId("site-card");
  const points = await inCard(card, "site-points");
  await points.getByRole("button", { name: /^\+ Kuchnia/ }).click();
  const est = points.getByTestId("points-estimate");
  await est.locator("summary").click();
  await expect(est).toContainText("z 6 punktów bez kabla");
  await expect(est).not.toContainText("Bez zestawu");
  await expect(est.getByTestId("points-estimate-items")).toContainText("Przewód YDYp 5×2,5");
  if (process.env.SHOT_DIR) await est.screenshot({ path: `${process.env.SHOT_DIR}/e5-szacunek.png` });

  const panel = await inCard(card, "site-measure");
  await panel.getByRole("button", { name: /Utwórz z punktów/ }).click();
  const row = panel.getByTestId("measure-circuit").filter({ hasText: "Płyta Kuchnia" });
  await row.getByRole("button", { expanded: false }).first().click();
  await row.getByLabel("Przewód").fill("ydyp 5x1.5");
  await row.getByLabel("Uwagi").click();
  await expect(est.getByTestId("points-estimate-items")).toContainText("Przewód YDYp 5×1,5");
  await expect(est.getByTestId("points-estimate-items")).not.toContainText("5×2,5");
});

test("kalkulatory elektryka: linia zasilająca, kilka obwodów razem, pętla, moc i rozdzielnica @mobile", async ({ page }) => {
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await page.goto("/praca");
  await page.getByRole("button", { name: "Narzędzia Pracy" }).click();
  await page.getByRole("button", { name: "Kalkulatory" }).click();
  const calc = page.getByTestId("calculators");

  const drop = calc.getByRole("region", { name: "Spadek napięcia" });
  await drop.getByLabel("Moc [W]", { exact: true }).fill("2300");
  await drop.getByLabel("Długość trasy [m]", { exact: true }).fill("20");
  await drop.getByRole("button", { name: "Linia zasilająca" }).click();
  await drop.getByLabel("Linia zasilająca: Moc [W]").fill("20000");
  await drop.getByLabel("Linia zasilająca: Długość trasy [m]").fill("50");
  await expect(calc.getByTestId("calc-vdrop-total")).toContainText("2,97%");

  const size = calc.getByRole("region", { name: "Przekrój i zabezpieczenie" });
  await size.getByLabel("Moc [W]").fill("3500");
  await size.getByLabel("Obwody ułożone razem").selectOption("3");
  await expect(calc.getByTestId("calc-cable-area")).toContainText("2,5mm²");

  await expect(calc.getByTestId("calc-loop-max")).toContainText("2,87Ω");
  await expect(calc.getByTestId("calc-home-power")).toContainText("30kVA");
  await calc.getByLabel("Wyłącznik 1-faz (B16): ile sztuk").fill("10");
  await expect(calc.getByTestId("calc-board-used")).toContainText("10mod.");

  // Nic nie wystaje w bok na telefonie.
  expect(await calc.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await untilOpaque(calc);
  expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include("[data-testid='calculators']").analyze()).violations.map((v) => v.id)).toEqual([]);
  if (process.env.SHOT_DIR) {
    for (const [i, name] of ["Spadek napięcia", "Przekrój i zabezpieczenie", "Największa pętla zwarcia", "Moc mieszkania", "Wielkość rozdzielnicy"].entries())
      await calc.getByRole("region", { name }).screenshot({ path: `${process.env.SHOT_DIR}/e6-${i}.png` });
  }
});

test("zdjęcia ścian przed zakryciem: braki, „bez przewodów” i PDF dla klienta @mobile", async ({ page }) => {
  await start(page, { on: ["elektryk"], def: "elektryk" });
  await skipCompanyQuestion(page);
  await page.goto("/praca");
  await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nowa budowa/ });
  await dialog.getByLabel("Nazwa budowy").fill("Klonowa 3");
  await dialog.getByRole("button", { name: "Utwórz budowę" }).click();
  const card = page.getByTestId("site-card");
  const points = await inCard(card, "site-points");
  await points.getByRole("button", { name: /^\+ Kuchnia/ }).click();
  const walls = points.getByTestId("room-walls");
  await expect(walls).toContainText("Brakuje: ściana 1, 2, 3, 4");
  await walls.getByRole("button", { name: /Zdjęcia ścian/ }).click();

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  await walls.getByRole("button", { name: "Zrób zdjęcie: Kuchnia · Ściana 1" }).click();
  await walls.getByTestId("wall-photo-input").setInputFiles({ name: "sciana.png", mimeType: "image/png", buffer: png });
  await expect(walls.getByRole("img", { name: "Przed zakryciem: Kuchnia · Ściana 1" })).toBeVisible();
  for (const n of [2, 3]) await walls.getByRole("button", { name: `Ściana ${n}: bez przewodów` }).click();
  await expect(walls.getByTestId("room-walls-missing")).toHaveText("Brakuje: ściana 4");
  await expect(points.getByTestId("site-routes")).toContainText("Brakuje zdjęć ścian: Kuchnia");
  expect(await walls.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).include("[data-testid='room-walls']").analyze()).violations.map((v) => v.id)).toEqual([]);
  if (process.env.SHOT_DIR) await walls.screenshot({ path: `${process.env.SHOT_DIR}/e7.png` });

  await points.getByRole("button", { name: "Zdjęcia tras dla klienta" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Zapisz PDF" }).click();
  if (process.env.SHOT_DIR) await (await download).saveAs(`${process.env.SHOT_DIR}/e7.pdf`);
  expect((await download).suggestedFilename().replace(/_/g, " ")).toMatch(/Trasy przed zakryciem.*Klonowa 3.*\.pdf$/);
});
