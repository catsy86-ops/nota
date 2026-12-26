import { test, expect, type Locator, type Page } from "@playwright/test";
import { skipCompanyQuestion } from "./helpers";

// Dzień hydraulika (plan H0.3): codzienna ścieżka w Pracy na telefonie, od wejścia na budowę po raport do szefa.
// Każdy krok zaczyna się w Dzienniku i liczy stuknięcia (kliknięcie albo wybór zdjęcia; pisanie się nie liczy).
// Cel planu to ≤ 3 stuknięcia na krok. `LIMIT` to stan dzisiejszy — test pilnuje, żeby nie było gorzej;
// kroki powyżej celu są w `opis.md` jako lista do poprawy. Wynik: adnotacje testu „stuknięcia”.

test.use({ isMobile: true, hasTouch: true });

const SITE = "Lipowa 5";
const GOAL = 3;
// Jednopikselowy PNG — wystarczy, żeby `prepareImage` zapisał zdjęcie.
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 22, 7, 12).getTime());
  await page.setViewportSize({ width: 390, height: 844 });
  await skipCompanyQuestion(page);
  await page.addInitScript((site) => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    const w = window as unknown as Record<string, unknown>;
    w.open = (url: string) => { w.__opened = url; return null; };
    // Udostępnianie PDF-u (protokół próby) jak na telefonie: zapamiętuje nazwę pliku zamiast arkusza systemu.
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: { files?: File[] }) => { w.__shared = d.files?.[0]?.name; },
    });
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site,
      journal: [{
        id: "wczoraj", at: new Date(2026, 9, 21, 9).getTime(), kind: "ok", topic: null, text: "Podejścia w łazience", site,
        checked: [], images: [], fittings: [{ name: "Kolano 16", qty: 4 }],
      }, {
        id: "proba", at: new Date(2026, 9, 21, 14).getTime(), kind: "ok", topic: null, text: "Próba pionu", site,
        checked: [], images: [], test: { medium: "water", bar: 9, minutes: 30, drop: 0, ok: true, readings: [{ at: 0, bar: 9 }, { at: 1800, bar: 9 }] },
      }],
    }));
  }, SITE);
});

test("dzień hydraulika: wejście, zdjęcie, kształtki, brak, etap, godziny, raport — stuknięcia na krok @mobile", async ({ page }) => {
  test.setTimeout(120_000);
  let taps = 0;
  const tap = async (el: Locator) => { await el.click(); taps++; };
  const results: string[] = [];

  /** Krok z Dziennika: liczy stuknięcia, sprawdza limit i wraca do Dziennika. `goal` — cel z tabeli miar planu. */
  async function step(name: string, limit: number, run: () => Promise<void>, goal = GOAL) {
    taps = 0;
    await run();
    results.push(`${name}: ${taps}${taps > goal ? ` (cel ${goal})` : ""}`);
    expect(taps, `${name}: stuknięcia`).toBeLessThanOrEqual(limit);
    await closeOverlays(page);
  }

  await page.goto("/praca");
  const journal = page.getByTestId("study-journal");
  await expect(journal).toBeVisible();
  const openCard = async () => {
    await tap(journal.getByRole("button", { name: `${SITE}: karta budowy` }).first());
    const card = page.getByTestId("site-card");
    await expect(card).toBeVisible();
    return card;
  };

  // Jednorazowa konfiguracja (nie codzienna czynność): szef jako odbiorca raportu.
  await journal.getByRole("button", { name: "Raport" }).click();
  const form = page.getByRole("form", { name: "Odbiorcy raportu w WhatsApp" });
  await page.getByTestId("journal-report").getByRole("button", { name: "WhatsApp: dodaj szefa lub grupę" }).click();
  await form.getByLabel("Imię").fill("Marek");
  await form.getByLabel("Numer WhatsApp").fill("600 100 200");
  await form.getByRole("button", { name: "Zapisz" }).click();
  await expect(form).toHaveCount(0);
  await closeOverlays(page);

  // Faza 3 planu wyglądu: na telefonie „Przed wejściem” stoi na zakładce Budowa (od niej Praca startuje bez zapisanej
  // zakładki). Z Dziennika to jedno stuknięcie więcej — liczymy je uczciwie, limit 3 = cel planu.
  await step("wejście na budowę", 3, async () => {
    await tap(page.getByRole("tab", { name: "Budowa" }));
    const check = page.getByTestId("site-home").getByTestId("entry-check");
    await tap(check.getByRole("button", { name: "Sprawdź listę" }));
    await tap(page.getByTestId("entry-check-dialog").getByTestId("entry-check-enter"));
    await expect(check.getByTestId("entry-check-stamp")).toHaveText("Wejście 07:12");
    await page.getByRole("tab", { name: "Dziennik" }).click();
  });

  await step("zdjęcie do wpisu", 2, async () => {
    const card = await openCard();
    await card.locator('input[type="file"][capture]:not([data-testid="point-photo-input"]):not([data-testid="cover-photo-input"])').setInputFiles({ name: "zdjecie.png", mimeType: "image/png", buffer: Buffer.from(PNG_B64, "base64") });
    taps++;
    await expect(page.getByText("Dodano zdjęcie jako wpis budowy")).toBeVisible();
  });

  await step("wpis z kształtkami", 3, async () => {
    await tap(page.getByRole("button", { name: /^(Wpis|Dokończ wpis|Dodaj wpis)$/ }));
    const sheet = page.getByTestId("journal-entry-sheet");
    // B1.1: najczęstsza kształtka jest od razu w rzędzie przycisków, bez otwierania sekcji.
    await tap(sheet.getByRole("button", { name: "+ Kolano 16" }));
    await tap(sheet.getByRole("button", { name: "Zapisz wpis" }));
    await expect(sheet).toHaveCount(0);
    await expect(journal.getByTestId("journal-fittings").first()).toHaveText("Kolano 16 × 1");
  });

  // B2.2: panele są w segmentach karty — przełączenie segmentu to dodatkowe stuknięcie.
  await step("brak materiału", 3, async () => {
    const card = await openCard();
    await tap(card.getByRole("tab", { name: "Materiał", exact: true }));
    const shortages = card.getByTestId("site-shortages");
    await shortages.getByLabel("Czego brakuje").fill("Rura PEX 16×2");
    await shortages.getByLabel("Ile").fill("50 m");
    await tap(shortages.getByRole("button", { name: "Dodaj brak" }));
    await expect(shortages.locator("[data-shortage-status]")).toHaveCount(1);
  });

  await step("odhaczony etap", 3, async () => {
    const card = await openCard();
    await tap(card.getByRole("tab", { name: "Dziś", exact: true }));
    const stage = card.getByTestId("site-stages").getByRole("checkbox", { name: /Kanalizacja podposadzkowa/ });
    await tap(stage);
    await expect(stage).toHaveAttribute("aria-checked", "true");
  });

  await step("godziny dnia", 3, async () => {
    const card = await openCard();
    await tap(card.getByTestId("site-thumb-bar").getByRole("button", { name: "Wpisz godziny" }));
    const dialog = page.getByRole("dialog", { name: /Godziny/ });
    await dialog.getByLabel(`Godziny: ${SITE}`).fill("8");
    await tap(dialog.getByRole("button", { name: "Zapisz" }));
    await expect(dialog).toHaveCount(0);
  });

  // P2.1: podpis klienta to jego pisanie palcem — nie liczy się jako stuknięcie hydraulika.
  await step("roboty dodatkowe z podpisem", 5, async () => {
    const card = await openCard();
    await tap(card.getByRole("tab", { name: "Pieniądze", exact: true }));
    const works = card.getByTestId("site-extra-works");
    await works.getByLabel("Opis robót dodatkowych").fill("Dodatkowy zawór pod zlewem");
    await works.getByLabel(/Kwota robót dodatkowych/).fill("180");
    await tap(works.getByRole("button", { name: "Dodaj roboty dodatkowe" }));
    await tap(works.getByRole("button", { name: "Podpis klienta" }));
    const sign = page.getByTestId("extra-work-sign");
    const pad = sign.getByTestId("signature-pad");
    await expect(pad).toBeVisible();
    await page.waitForTimeout(400); // czas: okno wjeżdża animacją — pozycja pola musi być już stała
    const box = await pad.boundingBox();
    if (!box) throw new Error("brak pola podpisu");
    await page.mouse.move(box.x + 30, box.y + 100);
    await page.mouse.down();
    for (const [dx, dy] of [[60, -40], [100, 10], [150, -30], [220, 5]]) await page.mouse.move(box.x + dx, box.y + 100 + dy, { steps: 4 });
    await page.mouse.up();
    await tap(sign.getByRole("button", { name: "Zapisz podpis" }));
    await expect(works.locator("[data-extra-work=accepted]")).toContainText("podpis");
    await expect(sign).toHaveCount(0); // okno podpisu znika animacją; Escape w trakcie trafiłby w nie, nie w kartę
  }, 4);

  // P3.1: po zakończonej próbie — z wpisu z próbą do PDF-u wysłanego dalej.
  await step("protokół próby do wysłania", 3, async () => {
    const entry = page.locator("[data-journal-entry]").filter({ hasText: "Próba pionu" });
    await tap(entry.getByRole("button", { name: "Opcje wpisu" }));
    await tap(page.getByRole("menuitem", { name: "Protokół próby" }));
    const dialog = page.getByTestId("test-protocol");
    await tap(dialog.getByTestId("test-protocol-pdf"));
    await expect(dialog).toHaveCount(0, { timeout: 30_000 });
    expect(await page.evaluate(() => (window as unknown as { __shared?: string }).__shared)).toBe(`Protokol proby - ${SITE}.pdf`);
  });

  await step("raport do szefa", 2, async () => {
    await tap(journal.getByRole("button", { name: "Raport" }));
    await tap(page.getByTestId("journal-report").getByRole("button", { name: "Szefowi (Marek)" }));
    const opened = await page.evaluate(() => (window as unknown as { __opened: string }).__opened);
    const text = decodeURIComponent(opened.split("?text=")[1]);
    expect(text).toContain(`*Raport: ${SITE}`);
    expect(text).toContain("Kolano 16");
  });

  test.info().annotations.push({ type: "stuknięcia", description: results.join(" · ") });
});

// P0.1: pierwsze uruchomienie — przykładowa budowa jednym stuknięciem z pustej Pracy.
test("pierwsze uruchomienie: przykładowa budowa w 1 stuknięciu @mobile", async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem("kaczy.study.v1"); localStorage.removeItem("kaczy.study.tab.v1"); sessionStorage.setItem("seeded", "1"); });
  await page.goto("/praca");
  await page.getByTestId("demo-site-show").click();
  await expect(page.getByTestId("demo-site-badge")).toHaveText("Przykład");
  await expect(page.getByTestId("site-home-card")).toContainText("Łazienka — ul. Lipowa 5");
  test.info().annotations.push({ type: "stuknięcia", description: "przykładowa budowa: 1" });
});

/** Zamyka otwarte okna i arkusze (Escape się nie liczy — to powrót, nie czynność). */
async function closeOverlays(page: Page) {
  for (let i = 0; i < 3; i++) {
    if (await page.locator('[role="dialog"][data-state="open"]').count() === 0) return;
    await page.keyboard.press("Escape");
  }
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
}
