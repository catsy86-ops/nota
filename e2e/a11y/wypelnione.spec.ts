import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { seedNotes, unstickThumbBar } from "../helpers";
import { SHIFT_TEST_PATTERNS, SHIFT_TEST_TYPES, withLegacyShifts } from "../helpers/shiftSeed";
import { TAGS } from "./shared";

// C4 planu końcowego i 4.5 planu dopracowania: axe na działach z danymi i na otwartych oknach. `a11yViewSuite` skanuje
// widoki prawie puste, więc nie widzi wierszy, kwot, plakietek ani formularzy. Tu mniej stylów (wspierane, W-2), za to treść.

const NOW = Date.now();
const DAY = 86_400_000;
const note = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id, title, content: "Mleko, chleb\n- [ ] zawór kulowy\n- [x] kolanka", color: "default", pinned: false, archived: false, labels: [], createdAt: NOW, updatedAt: NOW, ...extra,
});

const NOTES = [
  note("f-1", "Zakupy", { pinned: true, labels: ["dom"] }),
  note("f-2", "Odbiór instalacji", { color: "sky", reminder: NOW + 2 * 3_600_000 }),
  note("f-3", "Przegląd kotła", { color: "peach", reminder: NOW - 2 * DAY }),
  note("f-4", "Stara lista", { archived: true, labels: ["budowa"] }),
  note("f-5", "Do wyrzucenia", { trashed: true, trashedAt: NOW - DAY }),
];

/** Praca: dwie budowy, wpis z problemem. Klucz sprzed Yjs, aplikacja przenosi go przy starcie. */
async function seedStudy(page: Page) {
  await page.addInitScript((now) => {
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (sessionStorage.getItem("study-seeded")) return;
    sessionStorage.setItem("study-seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { id: "a", at: now - 3_600_000, kind: "ok", topic: null, text: "Podejścia w łazience", site: "Lipowa 5", checked: [], images: [] },
        { id: "b", at: now - 86_400_000, kind: "problem", topic: null, text: "Cieknie złączka przy pionie", site: "Lipowa 5", checked: [], images: [] },
        { id: "c", at: now - 5 * 86_400_000, kind: "ok", topic: null, text: "Pion", site: "Polna 2", checked: [], images: [] },
      ],
    }));
  }, NOW);
}

type Scene = { name: string; path: string; seed?: (page: Page) => Promise<void>; open?: (page: Page) => Promise<void> };

const SCENES: Scene[] = [
  { name: "dziś", path: "/dzis", seed: seedStudy, open: async (p) => { await expect(p.getByTestId("today-card")).toBeVisible(); } },
  { name: "tydzień", path: "/tydzien", seed: seedStudy, open: async (p) => { await expect(p.getByTestId("week-day").filter({ hasText: "Lipowa 5" }).first()).toBeVisible(); } },
  { name: "archiwum", path: "/archiwum", open: async (p) => { await expect(p.getByText("Stara lista").first()).toBeVisible(); } },
  { name: "kosz", path: "/kosz", open: async (p) => { await expect(p.getByText("Do wyrzucenia").first()).toBeVisible(); } },
  { name: "otwarta notatka", path: "/", open: async (p) => {
    await p.locator("[data-note-id-wrap]").getByRole("heading", { name: "Zakupy" }).click();
    await expect(p.getByRole("button", { name: "Zapisz", exact: true })).toBeVisible();
    // Na komputerze notatka edytuje się w kaflu, bez okna i krzyżyka.
    if ((p.viewportSize()?.width ?? 0) >= 640) return;
    // Przyklejony nagłówek edytora zasłaniał krzyżyk; próba stuknięcia sprawdza, co leży na wierzchu.
    await p.getByRole("button", { name: "Zamknij", exact: true }).click({ trial: true });
    // Dymek terminu na telefonie ustępuje otwartemu oknu, żeby nie zasłaniać „Zamknij”.
    await expect(p.locator('[data-sonner-toast][data-y-position="top"]')).toHaveCount(0);
  } },
  { name: "budowa", path: "/praca", seed: seedStudy, open: async (p) => {
    // Na komputerze Praca otwiera się na Nauce, a karta budowy czeka ukryta — stąd klik i `toBeVisible`.
    await p.getByRole("tab", { name: "Budowa", exact: true }).click();
    await expect(p.getByTestId("site-home-card")).toBeVisible();
    await expect(p.getByTestId("site-home-card")).toContainText("Lipowa 5");
  } },
  { name: "dziennik", path: "/praca", seed: seedStudy, open: async (p) => {
    await p.getByRole("tab", { name: "Dziennik" }).click();
    await expect(p.getByText("Cieknie złączka przy pionie").first()).toBeVisible();
  } },
  { name: "karta budowy", path: "/praca", seed: seedStudy, open: async (p) => {
    await p.getByRole("tab", { name: "Dziennik" }).click();
    await p.getByRole("button", { name: "Lipowa 5: karta budowy" }).first().click();
    await expect(p.getByTestId("site-card")).toBeVisible();
    await unstickThumbBar(p);
  } },
  { name: "długi", path: "/dlugi", open: async (p) => {
    await p.getByRole("button", { name: /^(Nowy wpis|Dodaj pierwszy wpis)$/ }).first().click();
    const form = p.getByRole("form", { name: "Nowy wpis" });
    await form.getByRole("radio", { name: "Pożyczka dla", exact: true }).click();
    await form.getByLabel("Kto").fill("Marek");
    await form.getByLabel("Kwota", { exact: true }).fill("120");
    await form.getByRole("button", { name: "Zapisz wpis" }).click();
    await expect(p.getByText(/Pożyczka dla: /).first()).toBeVisible();
  } },
  { name: "ćwiczenia", path: "/cwiczenia", open: async (p) => {
    // Na telefonie działy Ćwiczeń są w zakładkach, na komputerze stoją obok siebie.
    const training = p.getByRole("tab", { name: "Trening" });
    await expect(training.or(p.getByLabel("Powtórki, seria 1")).first()).toBeVisible();
    if (await training.isVisible()) await training.click();
    await p.getByLabel("Powtórki, seria 1").fill("8");
    await p.getByLabel("Ciężar kg, seria 1").fill("20");
    await p.getByRole("button", { name: "Zapisz serie" }).click();
    await expect(p.getByText(/8×20 kg/).first()).toBeVisible();
  } },
  { name: "okno terminu", path: "/przypomnienia", open: async (p) => {
    await p.getByRole("button", { name: "Nowy termin" }).first().click();
    await expect(p.getByRole("dialog", { name: "Nowy termin" })).toBeVisible();
  } },
  { name: "okno cyklu", path: "/grafik", seed: (p) => withLegacyShifts(p, { types: SHIFT_TEST_TYPES, patterns: SHIFT_TEST_PATTERNS }), open: async (p) => {
    await p.getByRole("button", { name: "Cykl", exact: true }).click();
    await expect(p.getByRole("dialog")).toBeVisible();
  } },
  ...(["wyglad", "ogolne", "kopia", "sync"] as const).map((tab): Scene => ({ name: `ustawienia ${tab}`, path: `/?settings=${tab}`, open: async (p) => { await expect(p.getByRole("dialog")).toBeVisible(); } })),
];

// Zeszyt w obu motywach na obu rozmiarach, pozostałe wspierane style na telefonie — tam układ jest ciaśniejszy, a kolory te same.
const LOOKS = [
  { skin: "zeszyt", theme: "light", sizes: [390, 1440] },
  { skin: "zeszyt", theme: "dark", sizes: [390, 1440] },
  { skin: "hydraulika", theme: "dark", sizes: [390] },
  { skin: "plan", theme: "dark", sizes: [390] },
  { skin: "neon", theme: "dark", sizes: [390] },
] as const;

for (const { skin, theme, sizes } of LOOKS) {
  for (const width of sizes) {
    test.describe(`a11y z danymi ${width} ${skin} ${theme}`, () => {
      const phone = width === 390;
      test.use({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
      for (const scene of SCENES) {
        test(scene.name, async ({ page }) => {
          await seedNotes(page, NOTES);
          await scene.seed?.(page);
          await page.addInitScript(([s, t]) => {
            localStorage.setItem("kaczy.skin.v1", JSON.stringify(s));
            localStorage.setItem("kaczy-theme", t);
            localStorage.setItem("kaczy.motion.v1", "reduced");
          }, [skin, theme] as const);
          await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
          await page.goto(scene.path);
          await expect(page.locator("main").first()).toBeAttached();
          await expect(page.locator(".view-skeleton")).toHaveCount(0);
          await scene.open?.(page);
          await page.waitForLoadState("networkidle");
          const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} [${n.any[0]?.message ?? n.html.slice(0, 160)}]`).join(" | ")}`)).toEqual([]);
        });
      }
    });
  }
}
