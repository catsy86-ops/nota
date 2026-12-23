import { test, expect, type Page } from "@playwright/test";
import { openJournalTool, seedNotes } from "./helpers";
import { prepare, settle, shoot, T } from "./helpers/visual";

// C4 planu końcowego: zrzuty ekranów z danymi, układów notatek, pustych stanów i pośrednich szerokości (360 i 768 px).
// `visual.spec.ts` ogląda działy prawie puste na 390 i 1440 px, więc rozjechany wiersz, tablica albo tablet przechodziły bokiem.

const DAY = 86_400_000;
const LOOKS = [{ skin: "zeszyt", theme: "light" }, { skin: "zeszyt", theme: "dark" }] as const;

const NOTES = [
  { id: "w-1", title: "Zakupy na budowę", content: "- [x] kolanka 90°\n- [ ] zawór kulowy\n- [ ] taśma teflonowa", color: "sky", pinned: true, archived: false, labels: ["budowa"], createdAt: T, updatedAt: T },
  { id: "w-2", title: "Odbiór instalacji", content: "Klient prosi o protokół i zdjęcia rozdzielacza.", color: "peach", pinned: false, archived: false, labels: [], reminder: T + 3 * 3_600_000, createdAt: T, updatedAt: T },
  { id: "w-3", title: "Bardzo długi tytuł notatki, który na wąskim ekranie musi się zawinąć albo skrócić", content: "Krótka treść", color: "default", pinned: false, archived: false, labels: ["dom", "budowa"], createdAt: T, updatedAt: T },
  { id: "w-4", title: "Numery liczników", content: "| Licznik | Stan |\n| --- | --- |\n| Woda | 118 |\n| Gaz | 2041 |", color: "yellow", pinned: false, archived: false, labels: ["dom"], createdAt: T, updatedAt: T },
];

async function seedStudy(page: Page) {
  await page.addInitScript(([t, day]) => {
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (sessionStorage.getItem("study-seeded")) return;
    sessionStorage.setItem("study-seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { id: "a", at: t - 3_600_000, kind: "ok", topic: null, text: "Podejścia w łazience", site: "Lipowa 5", checked: [], images: [] },
        { id: "b", at: t - day, kind: "problem", topic: null, text: "Cieknie złączka przy pionie", site: "Lipowa 5", checked: [], images: [] },
        { id: "c", at: t - 5 * day, kind: "ok", topic: null, text: "Pion", site: "Polna 2", checked: [], images: [] },
      ],
    }));
  }, [T, DAY] as const);
}

type Screen = { name: string; path: string; seed?: (page: Page) => Promise<void>; open?: (page: Page) => Promise<void> };

const layout = (value: string) => (page: Page) => page.addInitScript((v) => {
  const key = "kaczy.viewPrefs.v1";
  localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), layout: v }));
}, value);

const FILLED: Screen[] = [
  { name: "budowa", path: "/praca", seed: seedStudy, open: async (p) => {
    // Na komputerze Praca otwiera się na Nauce, a karta budowy czeka ukryta — stąd klik i `toBeVisible`.
    await p.getByRole("tab", { name: "Budowa", exact: true }).click();
    await expect(p.getByTestId("site-home-card")).toBeVisible();
    await expect(p.getByTestId("site-home-card")).toContainText("Lipowa 5");
  } },
  { name: "dziennik", path: "/praca", seed: seedStudy, open: async (p) => { await p.getByRole("tab", { name: "Dziennik" }).click(); await expect(p.getByText("Cieknie złączka przy pionie").first()).toBeVisible(); } },
  { name: "dzis", path: "/dzis", seed: seedStudy },
  ...(["list", "board", "table", "gallery"] as const).map((l): Screen => ({ name: `notatki-${l}`, path: "/", seed: layout(l) })),
  { name: "zlecenia-puste", path: "/praca", seed: seedStudy, open: async (p) => {
    await p.getByRole("tab", { name: "Dziennik" }).click();
    await openJournalTool(p, "jobs-open");
    await expect(p.getByTestId("jobs-dialog")).toBeVisible();
  } },
];

const SIZES = [
  { name: "komputer", width: 1440, height: 900, mobile: false },
  { name: "telefon", width: 390, height: 844, mobile: true },
] as const;

async function look(page: Page, skin: string, theme: "light" | "dark", screen: Screen) {
  await seedNotes(page, NOTES);
  await prepare(page, skin, theme, { seed: false });
  await screen.seed?.(page);
  await page.goto(screen.path);
  await settle(page);
  await screen.open?.(page);
  await settle(page);
}

for (const size of SIZES) {
  test.describe(`z danymi @visual ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, isMobile: size.mobile, hasTouch: size.mobile });
    for (const { skin, theme } of LOOKS) {
      for (const screen of FILLED) {
        test(`${screen.name} — ${skin}-${theme} @visual`, async ({ page }) => {
          await look(page, skin, theme, screen);
          await shoot(page, `${screen.name}-${size.name}-${skin}-${theme}.png`);
        });
      }
    }
  });
}

// Najwęższy telefon i tablet: tu układ zmienia liczbę kolumn i zawija główki.
for (const width of [360, 768]) {
  test.describe(`szerokość ${width} @visual`, () => {
    test.use({ viewport: { width, height: width === 360 ? 740 : 1024 }, isMobile: true, hasTouch: true });
    for (const screen of [...FILLED.slice(0, 3), { name: "notatki", path: "/" }, { name: "kalendarz", path: "/kalendarz" }, { name: "grafik", path: "/grafik" }] as Screen[]) {
      test(`${screen.name} @visual`, async ({ page }) => {
        await look(page, "zeszyt", "light", screen);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: "strona nie przewija się w bok" }).toBeLessThanOrEqual(0);
        await shoot(page, `${screen.name}-${width}.png`);
      });
    }
  });
}
