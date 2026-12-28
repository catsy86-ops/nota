import { test, expect, type Page } from "@playwright/test";
import { openJournalTool, openLearn, importQuizQuestions } from "./helpers";
import { SKINS } from "../src/lib/skinList";
import { DIFF_LIMIT, planPng, prepare, settle, shoot } from "./helpers/visual";
import { SHIFT_TEST_PATTERNS, SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// Zrzuty referencyjne głównych widoków (plan UI/UX 2026-10-25, Faza 0.1): 5 widoków × wszystkie style × 2 rozmiary.
// Plan wyglądu 2026-11-01, Faza 0: pozostałe działy (EXTRA_VIEWS) i edytor Planów w trzech wariantach
// (Zeszyt jasny i ciemny, Hydraulika) — wszystkie style dla każdego działu to byłoby ~180 zrzutów więcej.
// Tag @visual — poza codziennym `test:e2e`, uruchamia `npm run test:visual` (playwright.visual.config.ts).
// Zegar zamrożony na dzień roboczy przed 17:00 (bez dymku „raport gotowy”), animacje wyłączone,
// cytat dnia ukryty przez `data-visual-mask`. Zrzuty są zależne od systemu — bazowe robi się na tym samym OS.

const VIEWS = [
  { name: "notatki", path: "/" },
  { name: "przypomnienia", path: "/przypomnienia" },
  { name: "kalendarz", path: "/kalendarz" },
  { name: "grafik", path: "/grafik" },
  { name: "praca", path: "/praca" },
] as const;

const EXTRA_VIEWS = [
  { name: "dzis", path: "/dzis" },
  { name: "skrzynka", path: "/skrzynka" },
  { name: "tydzien", path: "/tydzien" },
  { name: "archiwum", path: "/archiwum" },
  { name: "kosz", path: "/kosz" },
  { name: "dlugi", path: "/dlugi" },
  { name: "cwiczenia", path: "/cwiczenia" },
  { name: "plany", path: "/plany" },
] as const;

const EXTRA_LOOKS = [
  { skin: "zeszyt", theme: "light" },
  { skin: "zeszyt", theme: "dark" },
  { skin: "hydraulika", theme: "light" },
] as const;

const SIZES = [
  { name: "komputer", viewport: { width: 1440, height: 900 }, mobile: false },
  { name: "telefon", viewport: { width: 390, height: 844 }, mobile: true },
] as const;


// Nowy plan 0.2: pulpitowe działy na szerokim ekranie — tu widać, czy treść ma limit szerokości.
test.describe("wygląd @visual szeroki", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  for (const look of EXTRA_LOOKS) {
    const tag = `${look.skin}-${look.theme}`;
    for (const view of [{ name: "dzis", path: "/dzis" }, { name: "kalendarz", path: "/kalendarz" }]) {
      test(`${view.name} 1920 — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto(view.path);
        await settle(page);
        await shoot(page, `${view.name}-szeroki-${tag}.png`);
      });
    }
  }
});

for (const size of SIZES) {
  test.describe(`wygląd @visual ${size.name}`, () => {
    test.use({ viewport: size.viewport, isMobile: size.mobile, hasTouch: size.mobile });

    for (const skin of SKINS) {
      for (const view of VIEWS) {
        test(`${view.name} — ${skin} @visual`, async ({ page }) => {
          await prepare(page, skin, "light");
          await page.goto(view.path);
          await settle(page);
          await shoot(page, `${view.name}-${size.name}-${skin}.png`);
        });
      }
    }

    // Nowy plan 0.1: główne działy także w ciemnym Zeszycie (reszta stylów tylko jasno).
    for (const view of VIEWS) {
      test(`${view.name} — zeszyt-dark @visual`, async ({ page }) => {
        await prepare(page, "zeszyt", "dark");
        await page.goto(view.path);
        await settle(page);
        await shoot(page, `${view.name}-${size.name}-zeszyt-dark.png`);
      });
    }

    // W-2 (2026-12-12): style w pełni wspierane także w drugim schemacie. Zrzuty wyżej pokazują schemat, w którym
    // styl powstał (`SKIN_SCHEME`: Plan, Neon i Hydraulika — ciemny; `kaczy-theme` steruje tylko Zeszytem),
    // tu wybór jasnego z mapy `kaczy.skinScheme.v1`.
    for (const skin of ["plan", "neon", "hydraulika"] as const) {
      for (const view of VIEWS) {
        test(`${view.name} — ${skin}-jasny @visual`, async ({ page }) => {
          await prepare(page, skin, "light", { scheme: "light" });
          await page.goto(view.path);
          await settle(page);
          await shoot(page, `${view.name}-${size.name}-${skin}-jasny.png`);
        });
      }
    }

    for (const look of EXTRA_LOOKS) {
      const tag = `${look.skin}-${look.theme}`;
      for (const view of EXTRA_VIEWS) {
        test(`${view.name} — ${tag} @visual`, async ({ page }) => {
          await prepare(page, look.skin, look.theme);
          await page.goto(view.path);
          await settle(page);
          await shoot(page, `${view.name}-${size.name}-${tag}.png`);
        });
      }

      // Nowy plan 2026-11-05, Etap 0.2: brakujące wzorce — okna, stany i ekrany poza działami.
      // Z service workerem (reszta zrzutów go nie ma): bez niego „Aktualizacje” mówią, że działają tu inaczej.
      test.describe(() => {
        test.use({ serviceWorkers: "allow" });
        for (const card of ["wyglad", "ogolne", "praca", "powiadomienia", "kopia", "sync"]) {
          test(`ustawienia-${card} — ${tag} @visual`, async ({ page }) => {
            await prepare(page, look.skin, look.theme);
            await page.goto(`/?settings=${card}`);
            await expect(page.getByRole("dialog", { name: "Ustawienia" })).toBeVisible();
            await settle(page);
            await shoot(page, `ustawienia-${card}-${size.name}-${tag}.png`);
          });
        }
      });

      test(`notatka-otwarta — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto("/");
        await settle(page);
        await page.locator("[data-note-id-wrap]").filter({ hasText: "Budowa" }).getByRole("heading", { name: "Budowa" }).click();
        // Telefon: okno edytora; komputer: edycja w miejscu kafla — w obu jest pole „Tytuł” z treścią.
        await expect(page.getByRole("textbox", { name: "Tytuł" }).first()).toHaveValue("Budowa");
        await settle(page);
        await shoot(page, `notatka-otwarta-${size.name}-${tag}.png`);
      });

      test(`paleta — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto("/");
        await settle(page);
        await page.keyboard.press("Control+k");
        await expect(page.getByRole("dialog").getByPlaceholder(/szukaj|wpisz|polec/i)).toBeVisible();
        await settle(page);
        await shoot(page, `paleta-${size.name}-${tag}.png`);
      });

      test(`skarbiec — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto("/");
        await settle(page);
        const card = page.locator("[data-note-id]").filter({ hasText: "Piwo" });
        if (!size.mobile) await card.hover();
        await card.getByRole("button", { name: "Więcej opcji" }).click();
        // Telefon: akcje kafla są w arkuszu poza kaflem — szukane na całej stronie.
        await page.getByRole("button", { name: "Zablokuj (notatka prywatna)" }).click();
        await expect(page.getByRole("dialog", { name: "Ustaw hasło skarbca" })).toBeVisible();
        await settle(page);
        await shoot(page, `skarbiec-${size.name}-${tag}.png`);
      });

      test(`pierwsze-uruchomienie — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme, { seed: false });
        await page.goto("/");
        await settle(page);
        await shoot(page, `pierwsze-uruchomienie-${size.name}-${tag}.png`);
      });

      test(`szukanie-pusto — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto("/");
        await settle(page);
        await page.getByRole("searchbox", { name: "Szukaj w notatkach" }).fill("kalafior");
        await expect(page.locator("[data-note-id]")).toHaveCount(0);
        await page.getByRole("searchbox", { name: "Szukaj w notatkach" }).blur();
        await settle(page);
        await shoot(page, `szukanie-pusto-${size.name}-${tag}.png`);
      });

      // Plan warstwy wizualnej W9.2: Praca–Dziennik i wycena — brakujące z dwunastu ekranów arkusza.
      const seedJournal = async (page: Page) => {
        await page.addInitScript(() => {
          localStorage.setItem("kaczy.tour.seen.v1", "1");
          if (sessionStorage.getItem("seeded")) return;
          sessionStorage.setItem("seeded", "1");
          localStorage.setItem("kaczy.study.v1", JSON.stringify({
            journal: [{ id: "a", at: new Date("2026-10-13T09:00:00").getTime(), kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }],
          }));
        });
      };

      test(`praca-dziennik — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await seedJournal(page);
        await page.goto("/praca");
        await page.getByRole("tab", { name: "Dziennik" }).click();
        await settle(page);
        await shoot(page, `praca-dziennik-${size.name}-${tag}.png`);
      });

      test(`praca-wycena — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await seedJournal(page);
        await page.goto("/praca");
        await page.getByRole("tab", { name: "Dziennik" }).click();
        const list = page.getByTestId("jobs-dialog");
        await expect(async () => {
          await openJournalTool(page, "jobs-open");
          await expect(list).toBeVisible({ timeout: 1000 });
        }).toPass();
        await list.getByRole("button", { name: "Nowe zlecenie" }).click();
        await page.getByLabel("Nazwa zlecenia").fill("Kowalski kran");
        await page.getByLabel("Klient", { exact: true }).fill("Jan Kowalski");
        await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
        const card = page.getByTestId("site-card");
        const form = card.getByRole("form", { name: "Nowa pozycja wyceny" });
        await form.getByLabel("Nazwa pozycji").fill("Montaż instalacji");
        await form.getByLabel("Cena za jednostkę (zł)").fill("1000");
        await form.getByRole("button", { name: "Dodaj" }).click();
        const doc = card.getByTestId("quote-doc");
        await expect(doc).toBeVisible();
        await settle(page);
        // Pasek przy kciuku przykleja się do dołu karty i zasłaniał w kadrze ostatnie przyciski dokumentu.
        await page.addStyleTag({ content: "[data-testid='site-thumb-bar'] { display: none !important }" });
        // Sam dokument wyceny, nie cała strona po przewinięciu (kadr ze środka zależał od wysokości karty — TODO 30.11).
        await expect(doc).toHaveScreenshot(`praca-wycena-${size.name}-${tag}.png`, { animations: "disabled", ...DIFF_LIMIT });
      });

      // W4.6: pola `Field` — błąd z ikoną przy polu, jednostka w polu, podpowiedź i „(nieobowiązkowe)”.
      test(`formularz-dlugi — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto("/dlugi");
        await settle(page);
        const form = page.getByRole("form", { name: "Nowy wpis" });
        if (!(await form.isVisible())) await page.getByRole("button", { name: /^(Nowy wpis|Dodaj pierwszy wpis)$/ }).first().click();
        await form.getByLabel("Kto").fill("Marek");
        await form.getByLabel("Kwota", { exact: true }).fill("abc");
        await form.getByRole("button", { name: "Zapisz wpis" }).click();
        await expect(form.getByRole("alert")).toBeVisible();
        // Wpisywanie przewinęło stronę — przy `fullPage` przyklejony nagłówek wypadłby w połowie zrzutu.
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await shoot(page, `formularz-dlugi-${size.name}-${tag}.png`);
      });

      test(`formularz-rodzaj-zmiany — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, patterns: SHIFT_TEST_PATTERNS }, "legacy-seeded-visual");
        await settle(page);
        await page.getByRole("button", { name: "Dodaj rodzaj zmiany" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Nazwa", { exact: true }).fill("Dwunastka");
        await dialog.getByLabel("Przerwa", { exact: true }).fill("30");
        await expect(dialog.getByLabel(/Przerwa od/)).toBeVisible();
        await settle(page);
        await shoot(page, `formularz-rodzaj-zmiany-${size.name}-${tag}.png`);
      });

      if (size.mobile) {
        test(`wiecej — ${tag} @visual`, async ({ page }) => {
          await prepare(page, look.skin, look.theme);
          await page.goto("/");
          await settle(page);
          await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
          await expect(page.getByRole("dialog", { name: "Więcej" })).toBeVisible();
          await settle(page);
          await shoot(page, `wiecej-${size.name}-${tag}.png`);
        });
      }

      test(`plany-edytor — ${tag} @visual`, async ({ page }) => {
        await prepare(page, look.skin, look.theme);
        await page.goto("/plany");
        await page.getByRole("button", { name: "Nowa analiza" }).click();
        const dialog = page.getByTestId("plan-new");
        await dialog.getByTestId("plan-file").setInputFiles({ name: "Parter.png", mimeType: "image/png", buffer: await planPng(page) });
        await dialog.getByRole("button", { name: "Utwórz analizę" }).click();
        await expect(page.getByTestId("plan-canvas")).toHaveAttribute("data-tx", /\d/);
        await expect(page.getByTestId("plan-background")).toHaveAttribute("data-ready", "true");
        await settle(page);
        await shoot(page, `plany-edytor-${size.name}-${tag}.png`);
      });

      // Plan wyglądu i UX 2026-12-13, Faza 0.1: quiz przed przebudową na trzy ekrany (Faza 4) — start, runda przed
      // i po odpowiedzi, wynik. `Math.random` z ziarnem: kolejność pytań i odpowiedzi jest losowa.
      test(`quiz — ${tag} @visual`, async ({ page }) => {
        await page.addInitScript(() => {
          let s = 20261213;
          Math.random = () => {
            s = (s + 0x6d2b79f5) | 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          };
        });
        await prepare(page, look.skin, look.theme);
        await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
        await page.goto("/praca");
        await openLearn(page, "Quiz");
        await importQuizQuestions(page);
        const quiz = page.getByRole("region", { name: "Quiz" });
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await shoot(page, `quiz-start-${size.name}-${tag}.png`);

        await quiz.getByRole("button", { name: /Zacznij|Start|Rozpocznij/ }).first().click();
        const answers = page.getByRole("group", { name: "Odpowiedzi" });
        await expect(answers).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await shoot(page, `quiz-runda-${size.name}-${tag}.png`);

        await answers.getByRole("button").first().click();
        await expect(page.getByRole("button", { name: "Dalej" })).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await shoot(page, `quiz-odpowiedz-${size.name}-${tag}.png`);

        for (let i = 1; i <= 10; i++) {
          if (i > 1) await answers.getByRole("button").first().click();
          await page.getByRole("button", { name: i < 10 ? "Dalej" : "Zobacz wynik" }).click();
        }
        await expect(page.getByRole("region", { name: "Wynik rundy" })).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await shoot(page, `quiz-wynik-${size.name}-${tag}.png`);
      });
    }
  });
}
