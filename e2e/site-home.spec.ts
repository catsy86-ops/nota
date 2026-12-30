import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Zakładka „Budowa” (plan Pracy na budowie, B2.1): bieżąca budowa, trzy duże przyciski, plan i braki.
test.use({ isMobile: true, hasTouch: true });

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    // Karta „Ustaw Pracę pod robotę” (W0.1) ma własny test niżej — tu zamknięta, żeby nie przesuwała ekranu.
    if (!sessionStorage.getItem("work-setup-open")) localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    // Przypomnienie o raporcie dnia/tygodnia zależy od godziny uruchomienia — wieczorem jego dymek zasłaniał
    // „Cofnij”. Oznaczamy je jako już pokazane (lokalny dzień i poniedziałek tygodnia, jak `dayKeyOf`).
    const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const now = new Date();
    localStorage.setItem("kaczy.study.reportNudged.v1", day(now));
    localStorage.setItem("kaczy.study.weekReportNudged.v1", day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))));
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { id: "a", at: Date.now() - 86_400_000, kind: "ok", topic: null, text: "Podejścia w łazience", site: "Lipowa 5", checked: [], images: [] },
        { id: "b", at: Date.now() - 5 * 86_400_000, kind: "ok", topic: null, text: "Pion", site: "Polna 2", checked: [], images: [] },
      ],
    }));
  });
});

test("telefon bez zapisu zaczyna od Budowy; zdjęcie, brak i przejście do karty @mobile", async ({ page }) => {
  await page.goto("/praca");
  const home = page.getByTestId("site-home");
  await expect(home).toBeVisible();
  await expect(page.getByRole("tab", { name: "Budowa" })).toHaveAttribute("data-state", "active");
  // Bieżąca budowa arkusza wygrywa z kolejnością w pigułkach.
  await expect(page.getByTestId("site-home-card")).toContainText("Lipowa 5");
  await expect(page.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Lipowa 5" })).toHaveAttribute("aria-pressed", "true");

  // Zdjęcie: jeden wybór pliku = nowy wpis tej budowy, bez opuszczania ekranu.
  await page.getByTestId("site-home-photo-input").setInputFiles({ name: "z.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") });
  await expect(page.getByText("Dodano zdjęcie do budowy „Lipowa 5”")).toBeVisible();
  await expect(home).toBeVisible();

  // Brak: panel pojawia się z fokusem na pierwszej częstej pozycji (P1.4: „+1” bez klawiatury); pole do wpisania jest obok.
  await page.getByTestId("site-home-shortage").click();
  const shortages = home.getByTestId("site-shortages");
  await expect(shortages.getByTestId("shortage-quick").getByRole("button").first()).toBeFocused();
  await shortages.getByLabel("Czego brakuje").fill("Rura PEX 16×2");
  // Enter wysyła formularz braku; na telefonie przycisk „Dodaj brak” bywa pod dymkami „Dodano zdjęcie” i „Raport dnia gotowy”.
  await shortages.getByLabel("Czego brakuje").press("Enter");
  await expect(shortages.locator("[data-shortage-status]")).toHaveCount(1);
  await expect(page.getByTestId("site-home-card")).toContainText("Braki 1");

  // Inna budowa z pigułek.
  await page.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Polna 2" }).click();
  await expect(page.getByTestId("site-home-card")).toContainText("Polna 2");

  // Karta budowy otwiera się w Dzienniku.
  await page.getByTestId("site-home-card").click();
  await expect(page.getByTestId("site-card")).toBeVisible();
  await expect(page.getByTestId("site-card")).toContainText("Polna 2");
});

test("Nauka grupuje Quiz, Tablicę i Listę, a powrót wraca do ostatniej podzakładki @mobile", async ({ page }) => {
  await page.goto("/praca");
  await expect(page.getByRole("tab", { name: "Quiz" })).toBeHidden();
  await page.getByRole("tab", { name: "Nauka" }).click();
  await page.getByRole("tab", { name: "Tablica" }).click();
  await expect(page.getByRole("tab", { name: "Tablica" })).toHaveAttribute("data-state", "active");
  await page.getByRole("tab", { name: "Budowa" }).click();
  await expect(page.getByTestId("site-home")).toBeVisible();
  await page.getByRole("tab", { name: "Nauka" }).click();
  await expect(page.getByRole("tab", { name: "Tablica" })).toHaveAttribute("data-state", "active");
});

test("bez żadnej budowy: pusty stan z przejściem do Dziennika @mobile", async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem("kaczy.study.v1"); sessionStorage.setItem("seeded", "1"); });
  await page.goto("/praca");
  await expect(page.getByTestId("site-home-empty")).toBeVisible();
  await page.getByRole("button", { name: "Otwórz Dziennik" }).click();
  await expect(page.getByTestId("study-journal")).toBeVisible();
});

// P1.1: główna akcja zależna od pory dnia — rano „Zacznij dzień”, po wejściu „Zrób zdjęcie”, po 15:00 z wpisem „Zakończ dzień”.
test("główna akcja Budowy: rano zacznij dzień, potem zdjęcie @mobile", async ({ page }) => {
  const morning = new Date(); morning.setHours(7, 0, 0, 0);
  await page.clock.setFixedTime(morning);
  await page.goto("/praca");
  const main = page.getByTestId("site-home-main");
  await expect(main).toHaveText("Zacznij dzień na Lipowa 5");
  await main.click();
  await expect(page.getByText("Zapisano wejście: Lipowa 5")).toBeVisible();
  await expect(main).toHaveAttribute("data-kind", "photo");
  // P1.2: pasek dnia pokazuje wejście.
  await expect(page.getByTestId("site-home-day")).toContainText("Na budowie od 7:00");
});

test("główna akcja Budowy: po 15:00 z wpisem z dziś — Zakończ dzień otwiera arkusz @mobile", async ({ page }) => {
  const afternoon = new Date(); afternoon.setHours(16, 0, 0, 0);
  await page.clock.setFixedTime(afternoon);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem("kaczy.study.v1") ?? "{}");
    if (raw.journal && !raw.journal.some((e: { id: string }) => e.id === "today")) {
      raw.journal.push({ id: "today", at: Date.now() - 3_600_000, kind: "ok", topic: null, text: "Dziś", site: "Lipowa 5", checked: [], images: [] });
      localStorage.setItem("kaczy.study.v1", JSON.stringify(raw));
    }
  });
  await page.goto("/praca");
  const main = page.getByTestId("site-home-main");
  await expect(main).toHaveText("Zakończ dzień");
  await main.click();
  await expect(page.getByTestId("end-day")).toBeVisible();
});

// W1.2 (plan „Praca w pracy”): przy głównym „Zrób zdjęcie” szybkie akcje nie powtarzają zdjęcia — trzeci kafel to „Godziny”.
test("główna akcja „Zrób zdjęcie”: zamiast kafla zdjęcia są Godziny tej budowy @mobile", async ({ page }) => {
  const morning = new Date(); morning.setHours(10, 0, 0, 0);
  await page.clock.setFixedTime(morning);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem("kaczy.study.v1") ?? "{}");
    if (raw.journal && !raw.journal.some((e: { id: string }) => e.id === "today")) {
      raw.journal.push({ id: "today", at: Date.now() - 3_600_000, kind: "ok", topic: null, text: "Dziś", site: "Lipowa 5", checked: [], images: [] });
      localStorage.setItem("kaczy.study.v1", JSON.stringify(raw));
    }
  });
  await page.goto("/praca");
  await expect(page.getByTestId("site-home-main")).toHaveText("Zrób zdjęcie");
  await expect(page.getByTestId("site-home-photo")).toHaveCount(0);
  await page.getByTestId("site-home-hours").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Lipowa 5");
});

// P1.5: bieżący etap jako pigułka — stuknięcie odhacza, „Cofnij” wraca.
test("etap w 2 stuknięciach: pigułka odhacza bieżący etap, Cofnij przywraca @mobile", async ({ page }) => {
  await page.goto("/praca");
  const pill = page.getByTestId("site-home-stage");
  await expect(pill).toHaveText("Kanalizacja podposadzkowa");
  await pill.click();
  await expect(page.getByText("Etap zrobiony: Kanalizacja podposadzkowa")).toBeVisible();
  await expect(pill).toHaveText("Rozprowadzenie wody");
  await expect(page.getByTestId("site-home-card")).toContainText("Etapy 1/7");
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(pill).toHaveText("Kanalizacja podposadzkowa");
});

// P1.4: brak w 2 stuknięciach — Brak → pigułka częstej pozycji („+1” zwiększa ilość otwartej).
test("brak w 2 stuknięciach: częste pozycje z +1 @mobile", async ({ page }) => {
  await page.goto("/praca");
  await page.getByTestId("site-home-shortage").click();
  const panel = page.getByTestId("site-shortages");
  // „Brak” oddaje fokus pierwszej pigułce w następnej klatce; tekst wpisany w tej samej chwili trafiłby w nią.
  await expect(panel.locator("[data-quick-shortage]").first()).toBeFocused();
  await panel.getByLabel("Czego brakuje").fill("Syfon 50");
  await panel.getByRole("button", { name: "Dodaj brak" }).click();
  const quick = panel.getByTestId("shortage-quick");
  await quick.getByRole("button", { name: "+1: Syfon 50" }).click();
  await expect(panel.locator("[data-shortage-status]")).toHaveCount(1);
  await expect(panel.locator("[data-shortage-status]").first()).toContainText("Syfon 50 · 2");
  await expect(page.getByText("Dodano brak: Syfon 50 · 2")).toBeVisible();
});

// P1.3: dwa zdjęcia z Budowy w ciągu 10 minut to jeden wpis; „Rozdziel zdjęcia” robi z nich dwa (z Cofnij).
const PNG_RED = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4IScHAAK2AQU0pnWqAAAAAElFTkSuQmCC";
test("serie zdjęć: dwa zdjęcia to jeden wpis, rozdzielenie i Cofnij @mobile", async ({ page }) => {
  await page.goto("/praca");
  const input = page.getByTestId("site-home-photo-input");
  await input.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") });
  await expect(page.getByText("Dodano zdjęcie do budowy „Lipowa 5”")).toBeVisible();
  await input.setInputFiles({ name: "b.png", mimeType: "image/png", buffer: Buffer.from(PNG_RED, "base64") });
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");
  const photoEntries = journal.locator("[data-journal-entry]").filter({ has: page.locator("img") });
  await expect(photoEntries).toHaveCount(1);
  await expect(photoEntries.first().locator("img")).toHaveCount(2);

  await photoEntries.first().getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByTestId("journal-split").click();
  await expect(page.getByText("Rozdzielono zdjęcia: 2 wpisy")).toBeVisible();
  await expect(photoEntries).toHaveCount(2);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(photoEntries).toHaveCount(1);
});

// R4.2: zdjęcie zostawione w kolejce przez zamkniętą aplikację dokańcza się przy wejściu do Pracy, bez duplikatu.
test("kolejka zdjęć: zaległe zdjęcie z poprzedniego uruchomienia trafia do dziennika @mobile", async ({ page, browserName }) => {
  // WebKit z Playwrighta na Windowsie nie zapisuje Blob/File w IndexedDB (transakcja kończy się błędem null) — to ograniczenie
  // przeglądarki testowej, nie Safari; kolejkę sprawdza tu Chromium (pixel-7), a logikę `photoQueue.test.ts`.
  test.skip(browserName === "webkit", "WebKit w Playwrightcie na Windowsie: brak Blob w IndexedDB");
  await page.goto("/");
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const file = new File([bytes], "z.png", { type: "image/png" });
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open("kaczy-photo-queue");
      req.onupgradeneeded = () => req.result.createObjectStore("photos");
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    await new Promise<void>((ok, fail) => {
      const tx = db.transaction("photos", "readwrite");
      tx.objectStore("photos").put({ file, site: "Lipowa 5", at: Date.now() - 120_000 }, `${Date.now()}-x`);
      tx.oncomplete = () => ok();
      tx.onerror = () => fail(tx.error);
    });
    db.close();
  }, PNG_B64);
  await page.goto("/praca");
  await expect(page.getByText("Dodano zdjęcie do budowy „Lipowa 5”")).toBeVisible();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const photoEntries = page.getByTestId("study-journal").locator("[data-journal-entry]").filter({ has: page.locator("img") });
  await expect(photoEntries).toHaveCount(1);
  // Ponowne wejście nie dodaje zdjęcia drugi raz (kolejka jest pusta).
  await page.reload();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(photoEntries).toHaveCount(1);
});

// P0.4: rzadkie narzędzia schowane pod „Więcej narzędzi”, jedno stuknięcie je pokazuje.
test("Budowa: narzędzia pod „Więcej narzędzi” @mobile", async ({ page }) => {
  await page.goto("/praca");
  await expect(page.getByTestId("site-home")).toBeVisible();
  const tools = page.getByTestId("site-home-tools");
  await expect(tools.getByRole("button", { name: "Kalkulatory" })).toBeHidden();
  await tools.getByText("Więcej narzędzi").click();
  await expect(tools.getByRole("button", { name: "Kalkulatory" })).toBeVisible();
});

// P0.2: pusty stan prowadzi prosto do założenia budowy, bez przechodzenia przez Dziennik.
test("bez żadnej budowy: „Dodaj pierwszą budowę” zakłada ją i pokazuje na Budowie @mobile", async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem("kaczy.study.v1"); sessionStorage.setItem("seeded", "1"); });
  await page.goto("/praca");
  await page.getByTestId("site-home-new").click();
  await page.getByLabel("Nazwa budowy").fill("Polna 7");
  await page.getByLabel("Nazwa budowy").press("Enter");
  await expect(page.getByTestId("site-home-card")).toContainText("Polna 7");
});

// P0.1 (plan Budowa i Dziennik): przykładowa budowa z pustego stanu, plakietka, usunięcie i „Cofnij”.
test("przykładowa budowa: pokaż, obejrzyj, usuń i cofnij @mobile", async ({ page }) => {
  // Bez animacji (jak `a11y.spec.ts`): axe w trakcie wjazdu dymka albo przejścia paska liczy kontrast z półprzezroczystości.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => { localStorage.removeItem("kaczy.study.v1"); sessionStorage.setItem("seeded", "1"); });
  await page.goto("/praca");
  await page.getByTestId("demo-site-show").click();
  await expect(page.getByTestId("site-home-card")).toContainText("Łazienka — ul. Lipowa 5");
  await expect(page.getByTestId("demo-site-badge")).toHaveText("Przykład");
  await expect(page.getByTestId("site-home-card")).toContainText("Etapy 3/7");
  await expect(page.getByTestId("site-home-card")).toContainText("Braki 1");
  // W1.5: braki najpierw, adres w osobnej linii.
  await expect(page.getByTestId("site-home-tally")).toHaveText(/^Braki 1 · Etapy 3\/7/);
  await expect(page.getByTestId("site-home-address")).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  await page.getByTestId("demo-site-remove").click();
  await expect(page.getByTestId("site-home-empty")).toBeVisible();
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(page.getByTestId("demo-site-badge")).toBeVisible();
});

// W1.1 + D-5 (plan „Praca w pracy”): „+” w dolnym pasku bierze budowę z ekranu, też przykładową; „Usuń przykład” zabiera wpis.
test("„+” na Budowie otwiera wpis z budową z ekranu, przykładowa zabiera wpis przy usunięciu @mobile", async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem("kaczy.study.v1"); sessionStorage.setItem("seeded", "1"); });
  await page.goto("/praca");
  await page.getByTestId("demo-site-show").click();
  await expect(page.getByTestId("site-home-card")).toContainText("Łazienka — ul. Lipowa 5");
  await page.getByRole("button", { name: "Nowy wpis z budowy" }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await expect(sheet.getByRole("button", { name: "Budowa: Łazienka — ul. Lipowa 5. Zmień" })).toBeVisible();
  await sheet.getByLabel("Co się dzieje?").fill("Wpis na przykładzie");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toBeHidden();
  // Po zapisie Praca pokazuje Dziennik — wpis jest przy przykładowej budowie.
  await expect(page.getByTestId("study-journal").locator("[data-journal-entry]").filter({ hasText: "Wpis na przykładzie" })).toBeVisible();

  await page.getByRole("tab", { name: "Budowa" }).click();
  await page.getByTestId("demo-site-remove").click();
  await expect(page.getByTestId("site-home-empty")).toBeVisible();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.getByText("Wpis na przykładzie")).toHaveCount(0);
});

// W0.1 (plan „Praca w pracy”): karta z ustawieniami pod pracę po pierwszej prawdziwej budowie; „Nie teraz” chowa ją na zawsze.
test("karta „Ustaw Pracę pod robotę”: przełączniki działają, „Nie teraz” chowa ją na zawsze @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("work-setup-open")) return;
    sessionStorage.setItem("work-setup-open", "1");
    localStorage.removeItem("kaczy.study.workSetupDone.v1");
  });
  await page.goto("/praca");
  const card = page.getByTestId("work-setup");
  await expect(card).toBeVisible();
  const result = await new AxeBuilder({ page }).include("[data-testid=work-setup]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  await card.getByRole("switch", { name: "Praca w dolnym pasku" }).click();
  await card.getByRole("switch", { name: "Otwieraj aplikację w Pracy" }).click();
  await card.getByRole("button", { name: "Włącz zestaw wyglądu „Budowa”" }).click();
  await expect(card.getByTestId("work-setup-preset-on")).toBeVisible();
  await expect(card.getByRole("switch", { name: "Praca w dolnym pasku" })).toBeChecked();
  await expect(card.getByRole("switch", { name: "Otwieraj aplikację w Pracy" })).toBeChecked();

  await card.getByRole("button", { name: "Nie teraz" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("site-home")).toBeVisible();
  await expect(page.getByTestId("work-setup")).toHaveCount(0);
});

// W3.1 (plan „Praca w pracy”): linia stanu danych pod szybkimi akcjami; stuknięcie otwiera Kopia i dane.
test("linia stanu danych: zapisane, kopia, bez pustej kolejki zdjęć; otwiera Kopia i dane @mobile", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.snapshot.last.v1", JSON.stringify({ date: Date.now(), notes: 3 })));
  await page.goto("/praca");
  const line = page.getByTestId("site-home-data");
  await expect(line).toContainText("Na telefonie: zapisane");
  await expect(line).toContainText("kopia: dziś");
  await expect(line).not.toContainText("zdjęcia w kolejce");
  await expect(line).not.toHaveAttribute("data-warn", /.*/);
  await line.click();
  await expect(page.getByRole("tab", { name: "Kopia i dane" })).toHaveAttribute("aria-selected", "true");
});

// Q2 (plan „Praca w pracy”): po „Zacznij dzień” kafel „Godziny” na pasku kciuka karty pokazuje czas na budowie.
test("po „Zacznij dzień” kafel Godziny w karcie pokazuje biegnący czas @mobile", async ({ page }) => {
  const morning = new Date(); morning.setHours(8, 0, 0, 0);
  await page.clock.setFixedTime(morning);
  await page.goto("/praca");
  const main = page.getByTestId("site-home-main");
  await expect(main).toHaveAttribute("data-kind", "start-day");
  await main.click();
  await page.getByTestId("site-home-card").click();
  const hours = page.getByTestId("site-thumb-bar").getByRole("button", { name: "Wpisz godziny (na budowie 0:00)" });
  await expect(hours).toHaveText("0:00");
});

// W2.1 (plan „Praca w pracy”): braki jako jedna linia pod planem — otwiera kartę → Materiał; pełny panel tylko po „Brak”.
test("braki jako jedna linia: kolejność ekranu i przejście do karty → Materiał @mobile", async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem("kaczy.study.v1"); sessionStorage.setItem("seeded", "1"); });
  await page.goto("/praca");
  await page.getByTestId("demo-site-show").click();
  const line = page.getByTestId("site-home-shortages");
  await expect(line).toContainText("1 brakuje");
  await expect(page.getByTestId("site-home").getByTestId("site-shortages")).toHaveCount(0);
  // Kolejność: karta → główna akcja → szybkie akcje → plan → braki.
  // Dziennik (z kartą „Przed wejściem” i jej planem) jest zamontowany w ukrytej zakładce — tylko Budowa.
  const y = async (id: string) => (await page.getByTestId("site-home").getByTestId(id).boundingBox())!.y;
  const order = [await y("site-home-card"), await y("site-home-main"), await y("site-home-voice"), await y("site-plan"), await y("site-home-shortages")];
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await line.click();
  const card = page.getByTestId("site-card");
  await expect(card.getByTestId("site-shortages")).toBeVisible();
});

test("Budowa z danymi nie ma naruszeń dostępności (WCAG 2.2 AA) @mobile", async ({ page }) => {
  await page.goto("/praca");
  await page.getByTestId("site-home-shortage").click();
  await expect(page.getByTestId("site-shortages")).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});

// R4.1 (decyzja PR-3): tryb jednej ręki jest domyślnie wyłączony; po 5 wpisach pada jedna propozycja.
test("jedna ręka: propozycja po wpisach, układ pod kciuk i cele 56 px @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.study.usage.v1", JSON.stringify({ wpis: { n: 5, last: Date.now() } }));
  });
  await page.goto("/praca");
  const home = page.getByTestId("site-home");
  await expect(home).toBeVisible();
  // Wyłączony: akcje nad planem, nie pod nim.
  await expect(home).not.toHaveAttribute("data-one-hand", /.*/);
  // Kafel „Wpis głosem” jest zawsze — „Zdjęcie” ustępuje „Godzinom”, gdy główna akcja to zdjęcie (W1.2).
  const photo = page.getByTestId("site-home-voice");
  const card = page.getByTestId("site-home-card");
  expect((await card.boundingBox())!.y).toBeLessThan((await photo.boundingBox())!.y);

  const offer = page.getByTestId("one-hand-offer");
  await expect(offer).toBeVisible();
  await offer.getByRole("button", { name: "Włącz" }).click();
  await expect(offer).toHaveCount(0);
  await expect(home).toHaveAttribute("data-one-hand", "true");

  // Włączony: akcje pod informacjami (bliżej kciuka), karta i akcje mają co najmniej 56 px.
  const plan = home.getByTestId("site-plan");
  if (await plan.count()) expect((await plan.first().boundingBox())!.y).toBeLessThan((await card.boundingBox())!.y);
  expect((await card.boundingBox())!.y).toBeLessThan((await photo.boundingBox())!.y);
  for (const el of [card, photo, page.getByTestId("site-home-shortage")]) {
    expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  }

  // Wybór zostaje po przeładowaniu i nie wraca propozycja.
  await page.reload();
  await expect(page.getByTestId("site-home")).toHaveAttribute("data-one-hand", "true");
  await expect(page.getByTestId("one-hand-offer")).toHaveCount(0);
});

test("jedna ręka: „Nie, dziękuję” zostawia układ i nie pyta ponownie @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.study.usage.v1", JSON.stringify({ wpis: { n: 9, last: Date.now() } }));
  });
  await page.goto("/praca");
  await page.getByTestId("one-hand-offer").getByRole("button", { name: "Nie, dziękuję" }).click();
  await expect(page.getByTestId("one-hand-offer")).toHaveCount(0);
  await expect(page.getByTestId("site-home")).not.toHaveAttribute("data-one-hand", /.*/);
  await page.reload();
  await expect(page.getByTestId("site-home")).toBeVisible();
  await expect(page.getByTestId("one-hand-offer")).toHaveCount(0);
});

