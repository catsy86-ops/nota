import { test, expect, type Page } from "@playwright/test";
import { openJournalTool, seedNotes } from "./helpers";
import { SHIFT_TEST_PATTERNS, SHIFT_TEST_TYPES } from "./helpers/shiftSeed";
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

// Terminy: zaległy, dzisiejszy, jutrzejszy, seria i daleki. Osobno od `NOTES`, żeby nie zmieniać zrzutów Notatek i Dziś.
const reminder = (id: string, title: string, at: number, extra: Record<string, unknown> = {}) => ({
  id, title, content: "", color: "default", pinned: false, archived: false, labels: [], createdAt: T, updatedAt: T, reminder: at, ...extra,
});
const REMINDERS = [
  reminder("t-1", "Przegląd kotła", T - 2 * DAY, { color: "peach" }),
  reminder("t-2", "Odbiór instalacji", T + 3 * 3_600_000, { color: "sky", content: "Klient prosi o protokół i zdjęcia rozdzielacza." }),
  reminder("t-3", "Dentysta", T + DAY),
  reminder("t-4", "Podlać kwiaty", T + 2 * DAY, { reminderRepeat: "weekly", labels: ["dom"] }),
  reminder("t-5", "Przedłużyć ubezpieczenie samochodu i sprawdzić termin badania technicznego", T + 20 * DAY),
];

/** Grafik: październik 2026 ze zmianami, nocami, urlopem, L4, notatką i nadgodzinami. Dziś (14.10, 12:00) trwa zmiana 06–14. */
async function seedShifts(page: Page) {
  const plan: Record<number, string> = { 1: "p", 2: "p", 5: "d", 6: "d", 7: "n", 8: "n", 12: "d", 13: "d", 14: "d", 15: "n", 16: "n", 19: "u", 20: "u", 22: "l4", 26: "p", 27: "p", 28: "b", 29: "b" };
  const days: Record<string, object> = Object.fromEntries(Object.entries(plan).map(([d, type]) => [`2026-10-${d.padStart(2, "0")}`, { type }]));
  days["2026-10-13"] = { type: "d", extraMin: 90, note: "Inwentaryzacja" };
  await page.addInitScript((json) => {
    if (sessionStorage.getItem("shifts-seeded")) return;
    sessionStorage.setItem("shifts-seeded", "1");
    localStorage.setItem("kaczy:shifts", json);
  }, JSON.stringify({ version: 2, types: SHIFT_TEST_TYPES, patterns: SHIFT_TEST_PATTERNS, days, hourlyRate: 40 }));
}

/** Po wpisywaniu: strona na górze i bez ramki fokusu, żeby zrzut nie zależał od ostatnio klikniętego pola. */
async function calm(page: Page) {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
}

// Długi i Ćwiczenia wpisywane przez formularze (żyją tylko w dokumencie Yjs). Każdy wpis ma inny dzień: przy tym samym
// dniu i zamrożonym zegarze o kolejności decydowałoby losowe id.
async function fillDebts(page: Page) {
  await page.getByRole("button", { name: /^(Nowy wpis|Dodaj pierwszy wpis)$/ }).first().click();
  const form = page.getByRole("form", { name: "Nowy wpis" });
  for (const [kind, person, amount, day, note] of [
    ["Pożyczka dla", "Marek", "1200", "2026-09-21", "Zaliczka na materiał"],
    ["Pożyczka od", "Anna Wiśniewska-Kowalczyk", "350,50", "2026-10-02", ""],
    ["Pożyczka dla", "Tomek", "80", "2026-10-09", "Paliwo"],
    ["Zwrot od", "Marek", "400", "2026-10-12", ""],
  ]) {
    await form.getByRole("radio", { name: kind, exact: true }).click();
    await form.getByLabel("Kto").fill(person);
    await form.getByLabel("Kwota", { exact: true }).fill(amount);
    await form.getByLabel("Dzień", { exact: true }).fill(day);
    await form.getByLabel("Za co").fill(note);
    await form.getByRole("button", { name: "Zapisz wpis" }).click();
    // Pusta kwota = zapis przeszedł; następny wpis nie nadpisze pól poprzedniego.
    await expect(form.getByLabel("Kwota", { exact: true })).toHaveValue("");
  }
  // Na telefonie otwarty formularz spycha listę osób; na komputerze stoi obok i przycisku nie ma.
  const collapse = page.getByRole("button", { name: "Zwiń formularz" });
  if (await collapse.isVisible()) await collapse.click();
  for (const person of ["Marek", "Anna Wiśniewska-Kowalczyk", "Tomek"]) await expect(page.getByRole("button", { name: new RegExp(person) }).first()).toBeVisible();
  await calm(page);
}

async function fillTraining(page: Page) {
  // Na telefonie działy Ćwiczeń są w zakładkach, na komputerze stoją obok siebie.
  const tab = page.getByRole("tab", { name: "Trening" });
  const reps = page.getByLabel("Powtórki, seria 1");
  await page.getByRole("button", { name: /Dodaj kreatynę/ }).click();
  await page.getByRole("checkbox", { name: "Wzięte: Kreatyna" }).click();
  if (await tab.isVisible()) await tab.click();
  const day = page.getByRole("group", { name: "Dzień treningu" });
  for (const [date, count, kg] of [["2026-10-07", "8", "20"], ["2026-10-12", "10", "20"], [null, "8", "24"]] as const) {
    if (date) {
      await day.getByRole("button", { name: "Inny dzień" }).click();
      await day.getByLabel("Dzień treningu: data").fill(date);
    } else await day.getByRole("button", { name: "Dziś" }).click();
    await reps.fill(count);
    await page.getByLabel("Ciężar kg, seria 1").fill(kg);
    await page.getByRole("button", { name: "Zapisz serie" }).click();
    await expect(reps).toHaveValue("");
    await page.getByTestId("rest-timer").getByRole("button", { name: "Pomiń" }).click();
  }
  await expect(page.getByTestId("training-today")).toContainText("8×24 kg");
  await calm(page);
}

type Screen = { name: string; path: string; notes?: unknown[]; seed?: (page: Page) => Promise<void>; open?: (page: Page) => Promise<void> };

const layout = (value: string) => async (page: Page) => {
  await page.addInitScript((v) => {
    const key = "kaczy.viewPrefs.v1";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), layout: v }));
  }, value);
};

const FILLED: Screen[] = [
  // `sw=off`: zrzuty blokują workera, a bez tego linia danych mówiłaby „brakuje plików”.
  { name: "budowa", path: "/praca?sw=off", seed: seedStudy, open: async (p) => {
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
  // Plan nadrzędny 1.6: te działy `visual.spec.ts` ogląda puste.
  { name: "terminy", path: "/przypomnienia", notes: REMINDERS, open: async (p) => { for (const r of REMINDERS) await expect(p.locator("main").first().getByText(r.title).first()).toBeVisible(); } },
  { name: "dlugi", path: "/dlugi", open: fillDebts },
  { name: "cwiczenia", path: "/cwiczenia", open: fillTraining },
  { name: "grafik", path: "/grafik", seed: seedShifts, open: async (p) => { await expect(p.getByRole("region", { name: "Bieżąca zmiana" })).toContainText("Dzień"); } },
  { name: "tydzien-plan", path: "/tydzien", notes: REMINDERS, seed: async (p) => { await seedStudy(p); await seedShifts(p); }, open: async (p) => { await expect(p.getByTestId("week-day").filter({ hasText: "Lipowa 5" }).first()).toBeVisible(); } },
];

const SIZES = [
  { name: "komputer", width: 1440, height: 900, mobile: false },
  { name: "telefon", width: 390, height: 844, mobile: true },
] as const;

async function look(page: Page, skin: string, theme: "light" | "dark", screen: Screen) {
  await seedNotes(page, screen.notes ?? NOTES);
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
