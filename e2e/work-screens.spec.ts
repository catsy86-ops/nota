import { expect, test, type Page } from "@playwright/test";
import { openJournalTool } from "./helpers";

// Audyt ekranów Pracy (E1–E27, docs-zrobione/audyt-praca-2026-12-23.md): długie nazwy mieszczą się w oknach, główna akcja jest
// nad dolnym paskiem, a fokus po zamknięciu okna wraca do przycisku, który je otworzył.
// Najwyżej 80 znaków: tyle mieści nazwa pozycji wyceny (`QUOTE_NAME_MAX`).
const LONG = "Demontaż starej instalacji wodnej i kanalizacyjnej w łazience na piętrze";
const LONG_SITE = "Osiedle Słoneczne etap drugi budynek B klatka czwarta mieszkanie 27";

async function seed(page: Page, sites: number) {
  await page.clock.setFixedTime(new Date(2026, 10, 2, 12, 0).getTime());
  await page.addInitScript(({ sites, first }) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    localStorage.setItem("kaczy.study.reportNudged.v1", "2026-11-02");
    localStorage.setItem("kaczy.study.weekReportNudged.v1", "2026-11-02");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: Array.from({ length: sites }, (_, i) => ({ id: `w${i}`, at: new Date(2026, 10, 1, 9).getTime() - i * 3_600_000, kind: "ok", topic: null, text: "Start", site: i === 0 ? first : `Budowa ${i + 1}`, checked: [], images: [] })),
    }));
  }, { sites, first: LONG_SITE });
}

/** O ile treść okna wystaje w bok — przewija się samo okno, więc strona tego nie pokaże. */
const overflow = (page: Page, testId: string) => page.getByTestId(testId).evaluate((el) => el.scrollWidth - el.clientWidth);

test("wycena i faktura z długą nazwą pozycji mieszczą się w oknie, nazwa i kwota są widoczne (E1–E3) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 1);
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(page.getByTestId("jobs-dialog")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByTestId("jobs-dialog").getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Kowalski kran");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const card = page.getByTestId("site-card");
  const form = card.getByRole("form", { name: "Nowa pozycja wyceny" });
  await form.getByLabel("Nazwa pozycji").fill(LONG);
  const price = form.getByLabel("Cena za jednostkę (zł)");
  expect((await price.boundingBox())!.width, "pole ceny pokazuje kwotę").toBeGreaterThan(80);
  await price.fill("12500");
  await form.getByRole("button", { name: "Dodaj" }).click();
  const item = card.getByTestId("job-item").getByText(LONG);
  expect((await item.boundingBox())!.width, "nazwa pozycji").toBeGreaterThan(200);
  expect(await overflow(page, "site-card")).toBe(0);

  await card.getByRole("group", { name: "Status zlecenia" }).getByRole("button", { name: "Zrobione" }).click();
  await card.getByTestId("job-invoice").click();
  const invoice = page.getByTestId("invoice-dialog");
  await expect(invoice.getByTestId("invoice-line")).toBeVisible();
  expect(await overflow(page, "invoice-dialog")).toBe(0);

  // E21: pierwsze pole z błędem dostaje fokus i jest oznaczone.
  await invoice.getByTestId("invoice-issue").click();
  await expect(invoice.getByTestId("invoice-problems")).toContainText("czynnym podatnikiem VAT");
  await expect(invoice.getByTestId("invoice-problems")).toContainText("Wpisz NIP sprzedawcy.");
  await expect(invoice.getByRole("button", { name: "Czynny podatnik VAT" })).toBeFocused();
  await invoice.getByRole("button", { name: "Czynny podatnik VAT" }).click();
  await invoice.getByTestId("invoice-issue").click();
  await expect(invoice.getByLabel("NIP sprzedawcy")).toHaveAttribute("aria-invalid", "true");
  await expect(invoice.locator("[aria-invalid=true]").first()).toBeFocused();
});

test("Budowa z trzema budowami: główna akcja nad dolnym paskiem, jeden wybór budowy (E7) @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 3);
  await page.goto("/praca");
  await expect(page.getByTestId("site-home-main")).toBeVisible();
  const main = (await page.getByTestId("site-home-main").boundingBox())!;
  expect(main.y + main.height, "dolna krawędź głównej akcji").toBeLessThan(771);
  await expect(page.getByTestId("site-home-pick")).toHaveCount(0);
  await expect(page.getByTestId("entry-check").getByRole("group", { name: "Wybór budowy na dziś" })).toHaveCount(0);
  // „Przed wejściem” idzie za budową wybraną na ekranie.
  await page.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Budowa 3" }).click();
  await expect(page.getByTestId("entry-check")).toContainText("Budowa 3");
});

test("wiele budów: lista z szukaniem zamiast długiego rzędu, fokus wraca do przycisku (E5, E23) @mobile", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 12);
  await page.goto("/praca");
  const open = page.getByTestId("site-home-pick");
  await expect(open).toHaveText("Wszystkie (12)");
  await expect(open, "widoczny bez przewijania rzędu w bok").toBeInViewport({ ratio: 1 });
  await open.click();
  const dialog = page.getByTestId("site-pick");
  await dialog.getByLabel("Szukaj budowy").fill("budowa 11");
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Budowa 11" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("site-home-card")).toContainText("Budowa 11");
  // Safari i WebKit na Windows nie ustawiają fokusu na stukniętym przycisku, tylko na najbliższym panelu nad nim, i tam
  // wraca. WebKit na Linuksie (GitHub) ustawia go na przycisku.
  if (browserName !== "webkit") await expect(open).toBeFocused();
  else await expect.poll(() => page.evaluate(() => document.activeElement?.matches('[data-testid="site-home-pick"], [role="tabpanel"]'))).toBe(true);
});

test("fokus po zamknięciu karty budowy Esc wraca do przycisku, który ją otworzył (E5)", async ({ page }) => {
  await seed(page, 1);
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Budowa" }).click();
  const open = page.getByTestId("site-home-card");
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("site-card")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("site-card")).toHaveCount(0);
  await expect(page.locator("body")).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.closest("main") !== null)).toBe(true);
});

test("plan na dziś: usunięcie zadania ma „Cofnij”, długa treść jest cała (E4, E12)", async ({ page }) => {
  await seed(page, 1);
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Budowa" }).click();
  // Ukryty Dziennik ma własny „Plan na dziś” (zakładki zostają w pamięci), stąd zawężenie do Budowy.
  const plan = page.getByTestId("site-home").getByTestId("site-plan");
  await plan.getByLabel("Nowe zadanie na dziś").fill(LONG);
  await plan.getByRole("button", { name: "Dodaj" }).click();
  const text = plan.getByText(LONG, { exact: true });
  expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), "bez ucięcia").toBe(true);
  await plan.getByRole("button", { name: `Usuń: ${LONG}` }).click();
  await expect(text).toHaveCount(0);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(text).toBeVisible();
});

test("plik, który nie jest zdjęciem, nie zapisuje się jako zdjęcie (E11)", async ({ page }) => {
  await seed(page, 1);
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Budowa" }).click();
  await page.getByTestId("site-home-photo-input").setInputFiles({ name: "zle.jpg", mimeType: "image/jpeg", buffer: Buffer.from("to nie jest zdjęcie") });
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: /zdjęci/i }).first()).toBeVisible();
  await expect(page.getByText(/^Dodano zdjęcie do budowy/)).toHaveCount(0);
});
