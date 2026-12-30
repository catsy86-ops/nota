import { test, expect, type Page } from "@playwright/test";
import { openLearn, inCard, inPapiery, importQuizQuestions } from "./helpers";

/** Nauka zapisuje się do IndexedDB (Yjs) asynchronicznie — przeładowanie dopiero po „Zapisano”. */
async function reloadWhenSaved(page: Page) {
  await expect(page.getByText("Zapisano", { exact: true })).toBeVisible();
  await page.reload();
}

/** Zakładka Dziennik i arkusz nowego wpisu (albo szkicu). */
async function openEntry(page: Page) {
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByRole("button", { name: /^(Wpis|Dokończ wpis|Dodaj wpis)$/ }).click();
  await expect(page.getByTestId("journal-entry-sheet")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("dział Praca: adres /praca, pozycja w pasku bocznym i zakładki @smoke", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-sidebar-group="praca"] button:not([aria-expanded])', { hasText: "Praca" }).click();
  await expect(page).toHaveURL(/\/praca$/);
  await expect(page.getByTestId("study-view")).toBeVisible();
  await expect(page.getByTestId("mastery-count")).toHaveText("0");
  // Komputer zaczyna od Nauki, więc widać też jej podzakładki.
  for (const name of ["Budowa", "Dziennik", "Nauka", "Quiz", "Tablica", "Lista"]) {
    await expect(page.getByRole("tab", { name })).toBeVisible();
  }
});

test("zakładka działu Praca jest zapamiętana po odświeżeniu", async ({ page }) => {
  await page.goto("/praca");
  await expect(page.getByRole("tab", { name: "Quiz" })).toHaveAttribute("data-state", "active");
  await openLearn(page, "Lista");
  await page.reload();
  await expect(page.getByRole("tab", { name: "Lista" })).toHaveAttribute("data-state", "active");
});

test("tablica: temat przechodzi między kolumnami i postęp przeżywa odświeżenie @smoke", async ({ page }) => {
  await page.goto("/praca");
  await openLearn(page, "Tablica");
  await expect(page.getByTestId("count-todo")).toHaveText("18");

  await page.getByRole("button", { name: /Spadki kanalizacji: przenieś do „W trakcie”/ }).click();
  await page.getByRole("button", { name: /Spadki kanalizacji: przenieś do „Umiem”/ }).click();
  await expect(page.getByTestId("count-todo")).toHaveText("17");
  await expect(page.getByTestId("count-done")).toHaveText("1");
  await expect(page.getByTestId("mastery-count")).toHaveText("1");
  // Pasek opanowania (plan 3.5): odcinek modułu z licznikiem; tematy są już tylko na Tablicy.
  await expect(page.locator('[data-mastery-module="kan"]')).toContainText(/Kanalizacja\s*1\//);

  await reloadWhenSaved(page);
  await openLearn(page, "Tablica");
  await expect(page.getByTestId("count-done")).toHaveText("1");
});

test("pasek opanowania: pieczątka „Umiem” dopiero, gdy cały moduł jest w „Umiem”", async ({ page }) => {
  await page.goto("/praca");
  await openLearn(page, "Tablica");
  const kan = [
    "Kielichy, uszczelki i fazowanie",
    "Napowietrzenie pionu",
    "Piony, rewizje i mocowania",
    "Próba kanalizacji na zalanie",
    "Spadki kanalizacji",
  ];
  for (const title of kan.slice(0, -1)) {
    await page.getByRole("button", { name: `${title}: przenieś do „W trakcie”` }).click();
    await page.getByRole("button", { name: `${title}: przenieś do „Umiem”` }).click();
  }
  await expect(page.locator("[data-mastery-stamp]")).toHaveCount(0);
  await page.getByRole("button", { name: `${kan[4]}: przenieś do „W trakcie”` }).click();
  await page.getByRole("button", { name: `${kan[4]}: przenieś do „Umiem”` }).click();
  await expect(page.locator('[data-mastery-module="kan"] [data-mastery-stamp]')).toHaveText("Umiem");
  await expect(page.locator('[data-mastery-module="woda"] [data-mastery-stamp]')).toHaveCount(0);
});

test("lista do nauki: odhaczanie, filtr krytycznych i ściąga wysokości", async ({ page }) => {
  await page.goto("/praca");
  await openLearn(page, "Lista");
  const progress = page.getByTestId("checklist-progress");
  await expect(progress).toContainText("0");

  await page.getByLabel(/Zdjęcia tras i punktów PRZED zakryciem/).check();
  await expect(progress).toContainText("1");

  await page.getByRole("button", { name: /Tylko punkty krytyczne/ }).click();
  await expect(page.getByText("Nasza rura to PERTAL²")).toHaveCount(0);
  await expect(page.getByText(/Tuleja nasunięta DO OPORU/)).toBeVisible();

  // Jedna ściąga wysokości (§8 P7): arkusz z nagłówka działu, ten sam co w liście kontrolnej.
  await page.getByRole("button", { name: "Wysokości", exact: true }).first().click();
  await expect(page.getByRole("cell", { name: "Prysznic" })).toBeVisible();
});

test("quiz: runda z 10 pytań kończy się wynikiem i zapisuje rundę", async ({ page }) => {
  await page.goto("/praca");
  await importQuizQuestions(page);
  await page.getByRole("button", { name: "Zacznij rundę" }).click();

  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Pytanie ${i} z 10`)).toBeVisible();
    await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
    await page.getByRole("button", { name: i < 10 ? "Dalej" : "Zobacz wynik" }).click();
  }

  await expect(page.getByRole("region", { name: "Wynik rundy" })).toBeVisible();
  await page.getByRole("button", { name: "Jeszcze raz" }).click();
  await expect(page.getByText("Pytanie 1 z 10")).toBeVisible();

  // Runda jest w dokumencie Yjs — przeżywa przeładowanie.
  await reloadWhenSaved(page);
  await expect(page.getByText(/Najlepszy wynik: \d+% · rund: 1/)).toBeVisible();
});

test("powtórki: pytania z rundy wracają następnego dnia jako „Na dziś: 10”, runda powtórek je zdejmuje", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.goto("/praca");
  await importQuizQuestions(page);
  await expect(page.getByTestId("due-chip")).toHaveCount(0);
  await page.getByRole("button", { name: "Zacznij rundę" }).click();
  for (let i = 1; i <= 10; i++) {
    await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
    await page.getByRole("button", { name: i < 10 ? "Dalej" : "Zobacz wynik" }).click();
  }
  await expect(page.getByRole("region", { name: "Wynik rundy" })).toBeVisible();
  // Tego samego dnia nic nie jest należne — najbliższy termin jutro.
  await expect(page.getByTestId("due-chip")).toHaveCount(0);
  await expect(page.getByText("Zapisano", { exact: true })).toBeVisible();

  // Trzy dni później (FSRS, P-6): dobre odpowiedzi wracają po 3 dniach, złe po jednym, więc wszystkie 10 jest do powtórki.
  await page.clock.setFixedTime(new Date(2026, 9, 17, 9, 0).getTime());
  await page.reload();
  await expect(page.getByTestId("due-chip")).toContainText("Na dziś: 10");
  await openLearn(page, "Tablica");
  await page.getByTestId("due-chip").click();
  await expect(page.getByText("Pytanie 1 z 10")).toBeVisible();
  await expect(page.getByText(/^Na dziś · /)).toBeVisible();
  for (let i = 1; i <= 10; i++) {
    await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
    await page.getByRole("button", { name: i < 10 ? "Dalej" : "Zobacz wynik" }).click();
  }
  await expect(page.getByRole("region", { name: "Wynik rundy" })).toBeVisible();
  // Dobre odpowiedzi odsunęły termin, złe wracają jutro — dziś już nic.
  await expect(page.getByTestId("due-chip")).toHaveCount(0);
  await expect(page.getByText(/Powtórki na dziś zrobione\. Następne: jutro\./)).toBeVisible();
});

test("problem z tematem: karta tematu pokazuje go, „Ćwicz teraz” w dzienniku startuje rundę tematu", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [
        { id: "p1", at: Date.now() - 86_400_000, kind: "problem", topic: "otulina", text: "Otulina za cienka na pionie\ndruga linia", site: "Lipowa 5", checked: [], images: [] },
      ],
    }));
  });
  await page.goto("/praca");
  await importQuizQuestions(page, { topic: "otulina", md: `P: Jak ma wyglądać otulina rur według standardu G-HEAT?
A: Szczelna: dociśnięta na styku i oklejona taśmą
N: Luźno naciągnięta, bez klejenia
N: Tylko na rurze zimnej
N: Pomijana na cyrkulacji` });
  await openLearn(page, "Tablica");
  const card = page.locator('[data-topic="otulina"]');
  await expect(card.locator('[data-topic-problem="open"]')).toContainText("Problem na budowie");
  await expect(card.locator('[data-topic-problem="open"]')).toContainText("Otulina za cienka na pionie");
  await expect(card.locator('[data-topic-problem="open"]')).not.toContainText("druga linia");

  await page.getByRole("tab", { name: "Dziennik" }).click();
  // Pigułka tematu filtruje dziennik, nie startuje quizu.
  await page.getByRole("button", { name: /^Pokaż wpisy z tematu: / }).click();
  await expect(page.getByRole("tab", { name: "Dziennik" })).toHaveAttribute("data-state", "active");
  await page.getByRole("button", { name: /^Ćwicz teraz: / }).click();
  await expect(page.getByRole("tab", { name: "Quiz" })).toHaveAttribute("data-state", "active");
  await expect(page.getByText(/^Pytanie 1 z \d+$/)).toBeVisible();

  // Rozwiązany problem: bez „Ćwicz teraz”, a na karcie jako rozwiązany.
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByRole("button", { name: "Oznacz jako rozwiązany" }).click();
  await expect(page.getByRole("button", { name: /^Ćwicz teraz: / })).toHaveCount(0);
  await openLearn(page, "Tablica");
  await expect(card.locator('[data-topic-problem="resolved"]')).toBeVisible();
});

test("statystyki: trafność per temat, dzień nauki i wpisy po rundzie quizu", async ({ page }) => {
  await page.goto("/praca");
  await importQuizQuestions(page);
  await page.getByRole("button", { name: "Statystyki" }).click();
  const stats = page.getByTestId("study-stats");
  // U2.13: bez żadnej rundy statystyki mówią tylko o budowie.
  await expect(stats.getByTestId("stats-months")).toBeVisible();
  await expect(stats.getByTestId("stats-days")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Zacznij rundę" }).click();
  for (let i = 1; i <= 10; i++) {
    await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
    await page.getByRole("button", { name: i < 10 ? "Dalej" : "Zobacz wynik" }).click();
  }
  await expect(page.getByRole("region", { name: "Wynik rundy" })).toBeVisible();
  const score = Number((await page.getByRole("region", { name: "Wynik rundy" }).locator("p").first().innerText()).split("/")[0]);

  await page.getByRole("button", { name: "Statystyki" }).click();
  await expect(stats.getByTestId("stats-tiles")).toContainText(`${score}/10 odpowiedzi`);
  await expect(stats.getByTestId("stats-tiles")).toContainText(`${Math.round(score * 10)}%`);
  await expect(stats.getByTestId("stats-topics").locator("li").first()).toBeVisible();
  await expect(stats.getByTestId("stats-days").locator("[data-studied]")).toHaveCount(1);
  await expect(stats.getByTestId("stats-months")).toBeVisible();
});

test("tablica: „Ćwicz” startuje rundę z jednego tematu, a „Zrób notatkę” dodaje notatkę", async ({ page }) => {
  await page.goto("/praca");
  await importQuizQuestions(page, { topic: "spadki", md: `P: Jaki typowy spadek zachowujemy na przewodach kanalizacji?
A: Ok. 2–3%
N: Ok. 0,2%
N: Ok. 10%
N: Brak spadku, poziomo` });
  await openLearn(page, "Tablica");
  await page.getByRole("button", { name: "Spadki kanalizacji: ćwicz pytania" }).click();

  // Temat „Spadki” ma dwa pytania (własne z importu i z kalkulatora, §4.4) — runda ma 2 pytania i wraca do quizu.
  await expect(page.getByRole("tab", { name: "Quiz" })).toHaveAttribute("data-state", "active");
  await expect(page.getByText("Pytanie 1 z 2")).toBeVisible();
  // Kolejność pytań w rundzie jest losowa: pierwsze dostaje błędną odpowiedź, drugie poprawną.
  const grp = page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button");
  const firstIsCalc = await page.getByText("Odcinek kanalizacji").isVisible();
  const firstCorrect = firstIsCalc ? "20 cm" : "Ok. 2–3%";
  const secondCorrect = firstIsCalc ? "Ok. 2–3%" : "20 cm";
  await grp.filter({ hasNotText: firstCorrect }).first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await grp.filter({ hasText: secondCorrect }).click();
  await page.getByRole("button", { name: "Zobacz wynik" }).click();
  await page.getByRole("button", { name: "Wróć do wszystkich" }).click();
  await expect(page.getByRole("button", { name: /Powtórka błędów \(1\)/ })).toBeVisible();

  // Zakładki nie kasują stanu; notatka z tematu pojawia się na liście notatek.
  await openLearn(page, "Tablica");
  await page.getByRole("button", { name: "Spadki kanalizacji: do notatki" }).click();
  await expect(page.getByText("Dodano notatkę „Nauka: Spadki kanalizacji”")).toBeVisible();
  await page.getByRole("button", { name: "Notatki" }).first().click();
  await expect(page.getByRole("heading", { name: "Nauka: Spadki kanalizacji" })).toBeVisible();
});

test("dziennik z budowy: lista kontrolna tematu, wpis liczy praktykę, problem cofa temat z „Umiem”", async ({ page }) => {
  await page.goto("/praca");
  await openLearn(page, "Tablica");
  await page.getByRole("button", { name: /Spadki kanalizacji: przenieś do „W trakcie”/ }).click();
  await page.getByRole("button", { name: /Spadki kanalizacji: przenieś do „Umiem”/ }).click();
  await expect(page.getByTestId("count-done")).toHaveText("1");

  // Z karty tematu prosto do arkusza wpisu, z już wybranym i rozwiniętym tematem.
  await page.getByRole("button", { name: "Spadki kanalizacji: wpis z budowy" }).click();
  await expect(page.getByRole("tab", { name: "Dziennik", includeHidden: true })).toHaveAttribute("data-state", "active");
  const sheet = page.getByTestId("journal-entry-sheet");
  await expect(sheet.getByLabel("Czego dotyczy")).toHaveValue("spadki");
  await expect(sheet.getByTestId("journal-topic-panel")).toContainText("Sprawdź przed przejściem dalej");

  await sheet.getByRole("button", { name: "Dodaj budowę" }).click();
  await sheet.getByLabel("Inwestycja / adres").fill("Dom testowy");
  await sheet.getByLabel("Inwestycja / adres").press("Enter");
  await expect(sheet.getByRole("button", { name: "Budowa: Dom testowy. Zmień" })).toBeVisible();
  await sheet.getByLabel(/Zachowaj wymagany spadek/).check();
  await expect(sheet.getByRole("button", { name: /Temat/ })).toContainText("1/1");
  await sheet.getByRole("radio", { name: "Problem" }).click();
  await sheet.getByLabel("Co się dzieje?").fill("Na odcinku do pionu spadek za mały");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toHaveCount(0);

  const entry = page.locator('[data-journal-entry="problem"]');
  await expect(entry).toContainText("Na odcinku do pionu spadek za mały");
  await expect(entry).toContainText("punkty 1/1");
  await expect(page.locator("[data-journal-site]")).toHaveText(["Dom testowy"]);
  await expect(page.getByTestId("journal-week")).toContainText("1 wpis, 1 problem");

  // Problem na budowie cofnął temat z „Umiem” do „W trakcie” i widać go na karcie.
  await openLearn(page, "Tablica");
  await expect(page.getByTestId("count-done")).toHaveText("0");
  await expect(page.getByTestId("count-doing")).toHaveText("1");
  await expect(page.locator('[data-topic="spadki"]')).toContainText("budowa 0×, problemów 1");

  await reloadWhenSaved(page);
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.locator('[data-journal-entry="problem"]')).toHaveCount(1);
});

test("dziennik: niezapisany wpis ze zdjęciem przeżywa zamknięcie arkusza, „Wpis z budowy” i odświeżenie", async ({ page }) => {
  // 1×1 px PNG.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.goto("/praca");
  await openEntry(page);
  const sheet = page.getByTestId("journal-entry-sheet");
  // Temat zwinięty: na budowie najpierw rodzaj, tekst i zdjęcie.
  await expect(sheet.getByRole("button", { name: /Temat/ })).toHaveAttribute("aria-expanded", "false");
  await sheet.getByLabel("Co się dzieje?").fill("Próba ciśnieniowa na 9 bar");
  await sheet.getByTestId("journal-photo-input").setInputFiles({ name: "budowa.png", mimeType: "image/png", buffer: png });
  await expect(sheet.getByRole("button", { name: "Usuń zdjęcie z wpisu" })).toHaveCount(1);
  await expect(sheet.getByRole("button", { name: "Zapisz wpis" })).toBeEnabled();

  // Zamknięcie arkusza i „Wpis z budowy” z karty nie kasują tekstu ani zdjęć.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Dokończ wpis" })).toBeVisible();
  await openLearn(page, "Tablica");
  await page.getByRole("button", { name: "Spadki kanalizacji: wpis z budowy" }).click();
  await expect(sheet.getByLabel("Czego dotyczy")).toHaveValue("spadki");
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Próba ciśnieniowa na 9 bar");

  await page.reload();
  await openEntry(page);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Próba ciśnieniowa na 9 bar");
  await expect(sheet.getByRole("button", { name: "Usuń zdjęcie z wpisu" })).toHaveCount(1);

  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.locator("[data-journal-entry]")).toContainText("Próba ciśnieniowa na 9 bar");
  await expect(page.getByRole("list", { name: "Zdjęcia wpisu" })).toHaveCount(1);
  // Po zapisie szkic pusty, temat zostaje.
  await openEntry(page);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("");
  await expect(sheet.getByRole("button", { name: /Temat/ })).toContainText("Spadki kanalizacji");
  await expect(sheet.getByRole("list", { name: "Zdjęcia we wpisie" })).toHaveCount(0);
});

test("dziennik: pusty wpis się nie zapisuje, usunięcie wpisu w arkuszu ma Cofnij", async ({ page }) => {
  await page.goto("/praca");
  await openEntry(page);
  const sheet = page.getByTestId("journal-entry-sheet");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.getByText("Wpisz, co się dzieje, albo dodaj zdjęcie, nagranie, próbę, kształtki, etap, pomiar spadku albo kod")).toBeVisible();
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Co się dzieje?").fill("Przejście przez ścianę w tulei");
  await sheet.getByLabel("Co się dzieje?").press("Control+Enter");
  await expect(page.locator("[data-journal-entry]")).toHaveCount(1);

  // Kosza na liście nie ma — usuwa się w arkuszu edycji.
  await expect(page.getByRole("button", { name: "Usuń wpis" })).toHaveCount(0);
  await page.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Edytuj wpis" }).click();
  await expect(sheet.getByRole("heading", { name: "Edytuj wpis" })).toBeVisible();
  await sheet.getByRole("button", { name: "Usuń" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("[data-journal-entry]")).toHaveCount(0);
  await page.getByRole("listitem").filter({ hasText: "Usunięto wpis" }).getByRole("button", { name: "Cofnij" }).click();
  await expect(page.locator("[data-journal-entry]")).toHaveCount(1);
});

test("dziennik: wpis „za wczoraj”, poprawka w arkuszu bez ruszania szkicu, problem rozwiązany", async ({ page }) => {
  await page.goto("/praca");
  await openEntry(page);
  const sheet = page.getByTestId("journal-entry-sheet");
  await expect(sheet.getByRole("button", { name: "Kiedy: teraz. Zmień" })).toBeVisible();
  await sheet.getByRole("button", { name: "Kiedy: teraz. Zmień" }).click();
  const yesterday = await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(16, 30, 0, 0);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T16:30`, label: d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" }) };
  });
  await sheet.getByLabel("Kiedy").fill(yesterday.value);
  await sheet.getByLabel("Kiedy").press("Enter");
  await expect(sheet.getByRole("button", { name: "Kiedy: wczoraj, 16:30. Zmień" })).toBeVisible();
  await sheet.getByRole("radio", { name: "Problem" }).click();
  await sheet.getByLabel("Co się dzieje?").fill("Przeciek na złączce");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();

  const entry = page.locator('[data-journal-entry="problem"]');
  await expect(entry).toContainText("16:30");
  await expect(page.getByRole("heading", { name: yesterday.label })).toBeVisible();
  await expect(page.getByRole("button", { name: "Otwarte (1)" })).toBeVisible();
  await expect(entry.getByTestId("journal-open-stamp")).toHaveText("OTWARTY");

  // Niezapisany szkic nowego wpisu czeka, a edycja starego go nie dotyka.
  await openEntry(page);
  await expect(sheet.getByRole("button", { name: "Kiedy: teraz. Zmień" })).toBeVisible();
  await sheet.getByLabel("Co się dzieje?").fill("Szkic na później");
  await page.keyboard.press("Escape");
  await entry.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Edytuj wpis" }).click();
  await expect(sheet.getByRole("heading", { name: "Edytuj wpis" })).toBeVisible();
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Przeciek na złączce");
  await expect(sheet.getByRole("button", { name: "Kiedy: wczoraj, 16:30. Zmień" })).toBeVisible();
  await sheet.getByLabel("Co się dzieje?").fill("Przeciek na złączce — dokręcona");
  await sheet.getByLabel("Problem rozwiązany").check();
  await sheet.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(entry).toContainText("Przeciek na złączce — dokręcona");
  await expect(entry).toContainText("Problem rozwiązany");
  await expect(page.getByRole("button", { name: "Otwarte", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dokończ wpis" })).toBeVisible();

  // Z listy: problem wraca do otwartych i znów da się go zamknąć; stan przeżywa odświeżenie.
  await entry.getByRole("button", { name: "Otwórz ponownie" }).click();
  await expect(page.getByRole("button", { name: "Otwarte (1)" })).toBeVisible();
  await expect(entry.getByTestId("journal-open-stamp")).toHaveText("OTWARTY");
  await entry.getByRole("button", { name: "Oznacz jako rozwiązany" }).click();
  await expect(page.getByRole("button", { name: "Otwarte", exact: true })).toBeVisible();
  await reloadWhenSaved(page);
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.locator('[data-journal-entry="problem"][data-resolved]')).toHaveCount(1);
  await openEntry(page);
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Szkic na później");
});

test("dziennik: dyktowanie dopisuje rozpoznany tekst do wpisu", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.dictation.consent", "1");
    class FakeRecognition {
      lang = ""; continuous = false; interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "trójniki rozsunięte trzydzieści centymetrów" } }] }), 30);
      }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  });
  await page.goto("/praca");
  await openEntry(page);
  const sheet = page.getByTestId("journal-entry-sheet");

  // `exact`: obok jest też „Dyktuj kształtki”.
  await sheet.getByRole("button", { name: "Dyktuj", exact: true }).click();
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("trójniki rozsunięte trzydzieści centymetrów");
  await sheet.getByRole("button", { name: "Zakończ dyktowanie" }).click();

  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(page.locator("[data-journal-entry]")).toContainText("trzydzieści centymetrów");
});

test.describe("dziennik na telefonie", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("telefon: tablica pokazuje jedną kolumnę z przełącznikiem, lista czyści odhaczenia z „Cofnij” @mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/praca");
    await openLearn(page, "Tablica");
    const columns = page.getByRole("radiogroup", { name: "Kolumna tablicy" });
    await expect(columns.getByRole("radio", { name: /Do nauki/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("region", { name: "Umiem" })).toBeHidden();
    const first = page.getByRole("region", { name: "Do nauki" }).locator("[data-topic]").first();
    const title = await first.locator("h4").innerText();
    await first.getByRole("button", { name: /przenieś do „W trakcie”/ }).click();
    await expect(page.getByText(`„${title.replace(/\s*⚠$/, "")}” → W trakcie`)).toBeVisible();
    await columns.getByRole("radio", { name: /W trakcie/ }).click();
    await expect(page.getByRole("region", { name: "W trakcie" }).locator("[data-topic]")).toHaveCount(1);

    await openLearn(page, "Lista");
    await page.locator('[id^="study-"]').first().click();
    await page.locator('[id^="study-"]').nth(1).click();
    await expect(page.getByTestId("checklist-progress")).toContainText("2/");
    await page.getByRole("button", { name: "Wyczyść odhaczenia" }).click();
    await expect(page.getByTestId("checklist-progress")).toContainText("0/");
    await page.getByRole("button", { name: "Cofnij" }).click();
    await expect(page.getByTestId("checklist-progress")).toContainText("2/");
  });

  test("telefon: „Dalej” w quizie bez przewijania, ściąga wysokości spod klucza i z arkusza wpisu @mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto("/praca");
    await openLearn(page, "Quiz");
    await importQuizQuestions(page);
    await page.getByRole("button", { name: "Zacznij rundę" }).click();
    for (let i = 1; i <= 3; i++) {
      await page.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
      await expect(page.getByRole("button", { name: "Dalej" })).toBeInViewport({ ratio: 1 });
      await page.getByRole("button", { name: "Dalej" }).click();
    }

    // U5: na telefonie skróty narzędzi są pod kluczem obok tytułu, nie w nagłówku Nauki.
    await expect(page.locator("[data-study-header]").getByRole("button", { name: "Wysokości", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Narzędzia Pracy" }).click();
    await page.locator("#work-tools").getByRole("button", { name: "Wysokości", exact: true }).click();
    const sheet = page.getByTestId("heights-sheet");
    await expect(sheet.getByRole("row", { name: /Umywalka/ })).toContainText("58");
    await page.keyboard.press("Escape");

    await page.getByRole("tab", { name: "Dziennik" }).click();
    await page.getByRole("button", { name: /^(Wpis|Dokończ wpis|Dodaj wpis)$/ }).click();
    const entry = page.getByTestId("journal-entry-sheet");
    await entry.getByRole("button", { name: /^(\+ |✓ )?Temat/ }).click();
    await entry.getByRole("combobox").first().selectOption("punkty");
    await entry.getByRole("button", { name: "Wysokości", exact: true }).click();
    await expect(page.getByTestId("heights-sheet").getByRole("row", { name: /Prysznic/ })).toContainText("110");
  });

  test("telefon bez zapisanej zakładki zaczyna od Budowy; nad Dziennikiem nie ma paska nauki, narzędzia są pod kluczem @mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/praca");
    await expect(page.getByRole("tab", { name: "Budowa" })).toHaveAttribute("data-state", "active");
    await page.getByRole("tab", { name: "Dziennik" }).click();
    await expect(page.getByRole("tab", { name: "Dziennik" })).toHaveAttribute("data-state", "active");
    // Faza 3 planu wyglądu: postęp nauki zostaje na zakładkach Nauki; narzędzia Pracy rozwijają się spod klucza.
    await expect(page.locator('[data-study-header="compact"]')).toBeHidden();
    const tools = page.getByRole("button", { name: "Narzędzia Pracy" });
    await expect(tools).toHaveAttribute("aria-expanded", "false");
    await tools.click();
    await expect(page.locator("#work-tools").getByRole("button", { name: "Przewodnik po Pracy" })).toBeVisible();
  });

  test("„+” w dolnym pasku i skrót z ekranu głównego otwierają arkusz wpisu od dołu", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/praca?wpis=1");
    const sheet = page.getByTestId("journal-entry-sheet");
    await expect(sheet).toBeVisible();
    await expect(page).toHaveURL(/\/praca$/);
    await expect(page.getByRole("tab", { name: "Dziennik", includeHidden: true })).toHaveAttribute("data-state", "active");
    // Na dotyku: aparat i galeria osobno, duże cele rodzaju wpisu.
    await expect(sheet.getByRole("button", { name: "Aparat" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Galeria" })).toBeVisible();
    await expect(sheet.getByTestId("journal-camera-input")).toHaveAttribute("capture", "environment");
    const box = await sheet.getByRole("radio", { name: "Problem" }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(60);
    // Przycisk zapisu przy dolnej krawędzi arkusza, w zasięgu kciuka.
    const cta = await sheet.getByRole("button", { name: "Zapisz wpis" }).boundingBox();
    expect(cta!.y + cta!.height).toBeGreaterThan(844 - 90);

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await openLearn(page, "Quiz");
    await page.getByRole("button", { name: "Nowy wpis z budowy" }).click();
    await expect(sheet).toBeVisible();
    await expect(page.getByRole("tab", { name: "Dziennik", includeHidden: true })).toHaveAttribute("data-state", "active");
  });

  test("bez internetu podpowiada mikrofon klawiatury", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/praca?wpis=1");
    await expect(page.getByTestId("journal-entry-sheet")).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByTestId("dictation-hint")).toContainText("mikrofonem na klawiaturze");
    await context.setOffline(false);
  });

  test("skrót „Wpis głosowy” otwiera arkusz i zdejmuje `glos` z adresu (U5)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/praca?wpis=1&glos=1");
    await expect(page.getByTestId("journal-entry-sheet")).toBeVisible();
    // Parametr `glos` znika z adresu jak `wpis`, żeby odświeżenie nie otwierało arkusza drugi raz.
    await expect(page).toHaveURL(/\/praca$/);
  });
});

test("dawny zapis Nauki z localStorage przechodzi do dokumentu raz i bez strat", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      board: { spadki: "done" }, rounds: 2, bestPercent: 70,
      journal: [{ id: "stary-1", at: Date.now() - 3600_000, kind: "ok", topic: null, text: "Wpis sprzed migracji", site: "", checked: [], images: [] }],
    }));
  });
  await page.goto("/praca");
  await expect(page.getByTestId("mastery-count")).toHaveText("1");
  await expect(page.getByText(/Najlepszy wynik: 70% · rund: 2/)).toBeVisible();
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.locator("[data-journal-entry]")).toHaveCount(1);

  // Usunięty po migracji wpis nie wraca z kopii w localStorage po przeładowaniu.
  await page.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Edytuj wpis" }).click();
  await page.getByTestId("journal-entry-sheet").getByRole("button", { name: "Usuń" }).click();
  await expect(page.locator("[data-journal-entry]")).toHaveCount(0);
  await reloadWhenSaved(page);
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.getByText("Wpis sprzed migracji")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kaczy.study.v1"))).toContain("stary-1");
});

test("dziennik: oś czasu dzień → budowa, szukanie bez ogonków, filtry i „Pokaż starsze”", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const h = 3600_000;
    const now = Date.now();
    const e = (id: string, at: number, kind: string, site: string, text: string) => ({ id, at, kind, topic: null, text, site, checked: [], images: [] });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [
        e("a", now - 60_000, "ok", "Lipowa 5", "Próba szczelności pionu"),
        e("b", now - 2 * 60_000, "problem", "Polna 2", "Żółta rura przecieka"),
        e("c", now - 45 * 24 * h, "note", "Lipowa 5", "Stary wpis z lata"),
      ],
    }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");

  // Ostatnie 30 dni, w dniu grupy budów; starszy wpis za przyciskiem.
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(2);
  await expect(journal.locator("[data-journal-site]")).toHaveText(["Lipowa 5", "Polna 2"]);
  await journal.getByRole("button", { name: "Pokaż starsze (1 wpis)" }).click();
  await expect(journal.getByText("Stary wpis z lata")).toBeVisible();

  // Szukanie bez ogonków przeszukuje cały dziennik.
  const search = journal.getByRole("searchbox", { name: "Szukaj w dzienniku" });
  await search.fill("zolta");
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(1);
  await expect(journal.getByTestId("journal-results")).toContainText("Pasuje: 1 wpis");
  await search.fill("lata");
  await expect(journal.getByText("Stary wpis z lata")).toBeVisible();
  await journal.getByRole("button", { name: "Wyczyść filtry" }).click();

  // Budowa i rodzaj.
  await journal.getByRole("group", { name: "Budowa" }).getByRole("button", { name: "Lipowa 5" }).click();
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(2);
  await journal.getByRole("button", { name: "Zrobione", exact: true }).click();
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(1);
  await expect(journal.getByText("Próba szczelności pionu")).toBeVisible();
  await journal.getByRole("button", { name: "Wyczyść filtry" }).click();

  // Licznik otwartych problemów filtruje do nich.
  await journal.getByRole("button", { name: /^Otwarte/ }).click();
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(1);
  await expect(journal.getByText("Żółta rura przecieka")).toBeVisible();
  await journal.getByRole("button", { name: "Oznacz jako rozwiązany" }).click();
  await expect(journal.getByText("Nic nie pasuje. Zmień słowa albo wyczyść filtry.")).toBeVisible();

  // Nowy wpis: ostatnie budowy pigułkami, przy wpisywaniu tylko pasujące.
  await journal.getByRole("button", { name: "Wpis", exact: true }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  const chips = sheet.getByTestId("journal-site-chips");
  await expect(chips.getByRole("button")).toHaveText(["Lipowa 5", "Polna 2"]);
  await chips.getByRole("button", { name: "Polna 2" }).click();
  await expect(sheet.getByRole("button", { name: "Budowa: Polna 2. Zmień" })).toBeVisible();
  await sheet.getByRole("button", { name: "Budowa: Polna 2. Zmień" }).click();
  await expect(chips.getByRole("button")).toHaveText(["Lipowa 5"]);
  await sheet.getByLabel("Inwestycja / adres").fill("pol");
  await expect(chips.getByRole("button")).toHaveText(["Polna 2"]);
  await chips.getByRole("button", { name: "Polna 2" }).click();
  await expect(sheet.getByRole("button", { name: "Budowa: Polna 2. Zmień" })).toBeVisible();
});

test("dziennik: raport budowy z godzinami z Grafiku — udostępnij, kopiuj, do notatki, wydruk", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(navigator, "share", { configurable: true, value: async (data: ShareData) => { w.__shared = data; } });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => { w.__copied = t; } } });
    window.print = () => {
      w.__printed = document.documentElement.classList.contains("printing-report") ? document.getElementById("report-print")?.textContent : null;
    };
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const at = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime();
    const e = (id: string, when: number, kind: string, site: string, text: string) => ({ id, at: when, kind, topic: null, text, site, checked: [], images: [] });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [
        e("a", at(14, 8, 15), "ok", "Lipowa 5", "Próba szczelności pionu"),
        e("b", at(14, 10, 20), "problem", "Lipowa 5", "Żółta rura przecieka"),
        // Polna 2 innego dnia niż Lipowa: dzień na dwóch budowach bez podziału godzin nie liczy się w całości (siteHours).
        e("c", at(13, 7), "note", "Polna 2", "Inwestor chce zmian"),
        e("d", at(13, 9), "note", "Lipowa 5", "Dostawa rur"),
      ],
    }));
    localStorage.setItem("kaczy:shifts", JSON.stringify({ version: 2, days: { "2026-10-14": { type: "b" } } }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByTestId("study-journal").getByRole("button", { name: "Raport" }).click();

  // Ostatnia budowa i dzień jej ostatniego wpisu; godziny z Grafiku.
  const dialog = page.getByTestId("journal-report");
  await expect(dialog.getByRole("combobox", { name: "Budowa raportu" }).locator("option:checked")).toHaveText("Lipowa 5");
  await expect(dialog.getByRole("button", { name: "Dziś" })).toHaveAttribute("aria-pressed", "true");
  const summary = dialog.getByTestId("report-summary");
  await expect(summary).toHaveText("2 wpisy · godziny pracy: 10 h · otwarte problemy: 1");
  await expect(dialog.locator("[data-report-work]")).toHaveText("Budowa 07:00–17:00 · 10 h");

  await dialog.getByRole("button", { name: "7 dni" }).click();
  await expect(summary).toHaveText("3 wpisy · godziny pracy: 10 h · otwarte problemy: 1");
  await expect(dialog.locator("[data-report-day]")).toHaveCount(2);
  await dialog.getByRole("combobox", { name: "Budowa raportu" }).selectOption("all");
  await expect(summary).toContainText("4 wpisy");
  await dialog.getByRole("combobox", { name: "Budowa raportu" }).selectOption({ label: "Lipowa 5" });

  // „Poprzedni miesiąc” (1.8 planu Praca 2026-10-24): wrzesień bez wpisów, potem z powrotem 7 dni.
  await dialog.getByRole("button", { name: "Poprzedni miesiąc" }).click();
  await expect(dialog.getByRole("button", { name: "Poprzedni miesiąc" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.locator("[data-report-day]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "7 dni" }).click();
  await expect(summary).toHaveText("3 wpisy · godziny pracy: 10 h · otwarte problemy: 1");

  await dialog.getByRole("button", { name: /Udostępnij/ }).click();
  const shared = await page.evaluate(() => (window as unknown as { __shared: ShareData }).__shared);
  expect(shared.title).toBe("Raport: Lipowa 5 — 8–14 października 2026");
  expect(shared.text).toContain("- 10:20 Problem otwarty: Żółta rura przecieka");
  expect(shared.text).toContain("Praca: Budowa 07:00–17:00 · 10 h");

  await dialog.getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("menuitem", { name: "Kopiuj tekst" }).click();
  await expect(page.getByText("Skopiowano raport")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toContain("# Raport: Lipowa 5");

  await dialog.getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("menuitem", { name: "Drukuj / PDF" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: string }).__printed)).toContain("Żółta rura przecieka");

  await dialog.getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("menuitem", { name: "Do notatki" }).click();
  await expect(page.getByText("Dodano notatkę „Raport: Lipowa 5 — 8–14 października 2026”")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/");
  await expect(page.getByText("Raport: Lipowa 5 — 8–14 października 2026")).toBeVisible();
});

test("dziennik: karta budowy — nazwa, adres, inwestor, raport z karty i archiwum", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const now = Date.now();
    const e = (id: string, at: number, kind: string, site: string, text: string) => ({ id, at, kind, topic: null, text, site, checked: [], images: [] });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [
        e("a", now - 60_000, "ok", "Lipowa 5", "Próba szczelności pionu"),
        e("b", now - 120_000, "problem", "Lipowa 5", "Żółta rura przecieka"),
        e("c", now - 180_000, "note", "Polna 2", "Inwestor chce zmian"),
      ],
    }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");

  // Stare wpisy z samą nazwą mają już kartę — z nagłówka budowy na osi czasu.
  await journal.getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  await expect(card.getByTestId("site-card-stats")).toContainText("2 wpisy · otwarte: 1 problem");
  await (await inPapiery(card)).getByRole("button", { name: /^Edytuj dane/ }).click();
  await card.getByLabel("Nazwa", { exact: true }).fill("polna 2");
  await expect(card.getByRole("alert")).toHaveText("Jest już budowa „Polna 2”");
  await expect(card.getByRole("button", { name: "Zapisz kartę" })).toBeDisabled();
  // Audyt UI #8: zamknięcie z błędnym formularzem nie gubi zmian po cichu — karta zostaje i pyta.
  await page.keyboard.press("Escape");
  await expect(page.getByText("Karta ma błąd: Jest już budowa „Polna 2”")).toBeVisible();
  await expect(card).toBeVisible();
  await card.getByLabel("Nazwa", { exact: true }).fill("Dom Nowaków");
  await card.getByLabel("Adres").fill("ul. Lipowa 5, Kraków");
  await card.getByLabel("Inwestor", { exact: true }).fill("Jan Nowak");
  await card.getByRole("button", { name: "Zapisz kartę" }).click();
  await expect(page.getByText("Zapisano kartę budowy")).toBeVisible();
  await expect(journal.locator("[data-journal-site]")).toHaveText(["Dom Nowaków", "Polna 2"]);

  // Raport z karty: ta budowa, adres i inwestor w nagłówku.
  await card.getByRole("button", { name: "Raport", exact: true }).click();
  const report = page.getByTestId("journal-report");
  await expect(report.getByRole("combobox", { name: "Budowa raportu" }).locator("option:checked")).toHaveText("Dom Nowaków");
  await expect(report.getByTestId("report-site-card")).toHaveText("ul. Lipowa 5, Kraków · inwestor: Jan Nowak");
  await page.keyboard.press("Escape");
  await expect(report).toHaveCount(0);

  // Paczka ZIP z karty: plik pobiera się od razu, nazwa z tytułu raportu.
  await journal.getByRole("button", { name: "Dom Nowaków: karta budowy" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    (await inPapiery(card)).getByRole("button", { name: "Paczka ZIP" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^Raport Dom Nowaków .*\.zip$/);
  await expect(page.getByText(/^Paczka gotowa: raport i 0 zdjęć/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Nowa nazwa w pigułkach arkusza i filtra.
  await journal.getByRole("button", { name: "Wpis", exact: true }).click();
  const sheet = page.getByTestId("journal-entry-sheet");
  await expect(sheet.getByTestId("journal-site-chips").getByRole("button")).toHaveText(["Dom Nowaków", "Polna 2"]);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const sites = journal.getByRole("group", { name: "Budowa" });
  await sites.getByRole("button", { name: "Dom Nowaków" }).click();
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(2);

  // Archiwum: znika z pigułek, wpisy zostają; „Archiwum (1)” ją pokazuje.
  await journal.getByRole("button", { name: "Karta budowy", exact: true }).click();
  await (await inPapiery(card)).getByRole("button", { name: "Do archiwum" }).click();
  // P-4: archiwizacja pyta; bez zaznaczenia zdjęcia zostają w pełnym rozmiarze.
  await page.getByRole("alertdialog").getByRole("button", { name: "Zarchiwizuj", exact: true }).click();
  await expect(card).toHaveCount(0);
  await journal.getByRole("button", { name: "Wyczyść filtry" }).click();
  await expect(sites.getByRole("button", { name: "Dom Nowaków" })).toHaveCount(0);
  await expect(journal.locator("[data-journal-entry]")).toHaveCount(3);
  await sites.getByRole("button", { name: "Archiwum (1)" }).click();
  await expect(sites.getByRole("button", { name: "Dom Nowaków" })).toBeVisible();

  await reloadWhenSaved(page);
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(journal.locator("[data-journal-site]")).toHaveText(["Dom Nowaków", "Polna 2"]);
  await journal.getByRole("button", { name: "Dom Nowaków: karta budowy" }).click();
  await (await inPapiery(card)).getByRole("button", { name: /^Edytuj dane/ }).click();
  await expect(card.getByLabel("Inwestor", { exact: true })).toHaveValue("Jan Nowak");
  await expect(card.getByTestId("site-card-stats")).toContainText("w archiwum");
});

test("stary adres /nauka nadal otwiera dział Praca", async ({ page }) => {
  await page.goto("/nauka");
  await expect(page.getByRole("heading", { name: "Praca", level: 1 })).toBeVisible();
});

test("dziennik: pusty wpis na budowie podpowiada wcześniejsze teksty tej budowy", async ({ page }) => {
  await page.goto("/praca");
  await openEntry(page);
  let sheet = page.getByTestId("journal-entry-sheet");
  await sheet.getByRole("button", { name: "Dodaj budowę" }).click();
  await sheet.getByLabel("Inwestycja / adres").fill("Dom podpowiedzi");
  await sheet.getByLabel("Inwestycja / adres").press("Enter");
  await sheet.getByLabel("Co się dzieje?").fill("Montaż pionu w piwnicy");
  await sheet.getByRole("button", { name: "Zapisz wpis" }).click();
  await expect(sheet).toHaveCount(0);
  await reloadWhenSaved(page);

  await openEntry(page);
  sheet = page.getByTestId("journal-entry-sheet");
  // Budowa z poprzedniego wpisu zostaje wybrana — podpowiedzi są od razu.
  await expect(sheet.getByRole("button", { name: "Budowa: Dom podpowiedzi. Zmień" })).toBeVisible();
  const chips = sheet.getByTestId("journal-text-suggestions");
  await expect(chips).toContainText("Montaż pionu w piwnicy");
  await chips.getByRole("button", { name: "Montaż pionu w piwnicy" }).click();
  await expect(sheet.getByLabel("Co się dzieje?")).toHaveValue("Montaż pionu w piwnicy");
  await expect(chips).toHaveCount(0);
});

test("dziennik bez wpisów: szkic zeszytu i zaproszenie do pierwszego wpisu", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const empty = page.locator('[data-testid="study-journal"] [data-status="empty"]');
  await expect(empty).toBeVisible();
  await expect(empty.getByTestId("empty-illustration")).toBeVisible();
  await expect(empty.getByText("Brak wpisów", { exact: true })).toBeVisible();
  await expect(empty.getByRole("button", { name: "Dodaj wpis" })).toBeVisible();
});

test("statystyki: karta doświadczenia na pustym stanie i pobranie pliku .md", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("button", { name: "Statystyki" }).click();
  const stats = page.getByTestId("study-stats");
  const card = stats.getByTestId("experience-card");
  await expect(card).toContainText("0 z 18");
  await expect(card).toContainText("jeszcze bez rund");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    stats.getByRole("button", { name: "Pobierz .md" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^karta-doswiadczenia-\d{4}-\d{2}-\d{2}\.md$/);
});

test("dziennik: karta budowy zapisuje niezapisaną zmianę przy „Pokaż wpisy”", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const now = Date.now();
    const e = (id: string, at: number, kind: string, site: string, text: string) => ({ id, at, kind, topic: null, text, site, checked: [], images: [] });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [e("a", now - 60_000, "ok", "Lipowa 5", "Próba szczelności pionu")],
    }));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");
  await journal.getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  await (await inPapiery(card)).getByRole("button", { name: /^Edytuj dane/ }).click();
  await card.getByLabel("Adres").fill("ul. Testowa 9, Gdańsk");
  // Bez zapisania kartą — „Pokaż wpisy” ma najpierw zapisać adres.
  await card.getByRole("button", { name: /Pokaż wpisy/ }).click();
  await journal.getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  // Zwinięte dane pokazują zapisany adres w linijce podsumowania.
  await expect((await inCard(page, "site-data"))).toContainText("ul. Testowa 9, Gdańsk");
});
