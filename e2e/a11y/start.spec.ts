import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { untilStill } from "../helpers";
import { TAGS } from "./shared";

// Krok 5.8: dostępność pierwszego uruchomienia (pytanie „Do czego użyjesz NOTEK?”, `OnboardingTour`). Pozostałe audyty
// ustawiają `kaczy.tour.seen.v1`, więc tego ekranu nie widzą — tu klucza celowo nie ma i nie ma też `seedNotes`.

const SIZES = [
  { name: "390", viewport: { width: 390, height: 844 }, phone: true },
  { name: "1440", viewport: { width: 1440, height: 900 }, phone: false },
] as const;
const THEMES = ["light", "dark"] as const;
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

/** Pierwsze wejście w danym motywie, bez animacji: axe w trakcie wjazdu liczy kontrast z półprzezroczystości. */
async function firstRun(page: Page, theme: (typeof THEMES)[number]): Promise<Locator> {
  await page.addInitScript((t) => {
    localStorage.setItem("kaczy-theme", t);
    localStorage.setItem("kaczy.motion.v1", "reduced");
  }, theme);
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
  await page.goto("/");
  const tour = page.getByTestId("onboarding-tour");
  await expect(tour).toBeVisible();
  await expect(page.locator("html")).toHaveClass(theme === "dark" ? /(^|\s)dark(\s|$)/ : /^(?!.*(^|\s)dark(\s|$))/);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return tour;
}

/** Karta o tytule `title` jest na ekranie i cała strona z oknem przechodzi audyt. */
async function expectClean(page: Page, tour: Locator, title: string) {
  await expect(tour.getByRole("heading", { name: title })).toBeVisible();
  await untilStill(tour);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), `karta „${title}”`).toEqual([]);
}

for (const size of SIZES) {
  test.describe(`a11y pierwsze uruchomienie ${size.name}`, () => {
    test.use({ viewport: size.viewport, isMobile: size.phone, hasTouch: size.phone });

    for (const theme of THEMES) {
      test(`pytanie, każda odpowiedź, branże i „Gotowe” — ${theme}`, async ({ page }) => {
        const tour = await firstRun(page, theme);
        const question = "Do czego użyjesz NOTEK?";
        await expect(tour.getByRole("radio", { name: /^Wszystko/ })).toBeChecked();
        await expectClean(page, tour, question);

        await tour.getByRole("radio", { name: /^Notatki i przypomnienia/ }).click();
        await expect(tour.getByRole("radio", { name: /^Notatki i przypomnienia/ })).toBeChecked();
        await expectClean(page, tour, question);

        // „Praca na budowie” dokłada drugą grupę: branże.
        await tour.getByRole("radio", { name: /^Praca na budowie/ }).click();
        await tour.getByRole("radio", { name: "Elektryk" }).click();
        await expect(tour.getByRole("radio", { name: "Elektryk" })).toBeChecked();
        await expectClean(page, tour, question);

        await tour.getByRole("button", { name: "Dalej" }).click();
        await expect(tour.getByTestId("tour-where")).toContainText("Praca");
        await expectClean(page, tour, "Gotowe, dodaj budowę");
      });
    }
  });
}

test.describe("a11y pierwsze uruchomienie, iPhone", () => {
  test.use({ viewport: SIZES[0].viewport, isMobile: true, hasTouch: true, userAgent: IPHONE_SAFARI });

  for (const theme of THEMES) {
    test(`Safari: karta „Najpierw dodaj do ekranu” i dalsze — ${theme}`, async ({ page }) => {
      const tour = await firstRun(page, theme);
      await expect(tour.getByText("Do ekranu początkowego")).toBeVisible();
      await expectClean(page, tour, "Najpierw dodaj do ekranu");
      await tour.getByRole("button", { name: "Dalej" }).click();
      await expectClean(page, tour, "Do czego użyjesz NOTEK?");
      await tour.getByRole("button", { name: "Dalej" }).click();
      await expectClean(page, tour, "Gotowe, pisz");
    });

    test(`aplikacja z ekranu początkowego: „Przenieś dane z przeglądarki” — ${theme}`, async ({ page }) => {
      // Safari w aplikacji z ekranu początkowego ustawia `navigator.standalone` (`usePwaInstall`).
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
      const tour = await firstRun(page, theme);
      await expect(tour.getByTestId("tour-move-in")).toBeVisible();
      await expectClean(page, tour, "Do czego użyjesz NOTEK?");
    });
  }
});
