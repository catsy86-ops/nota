import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";

/** Ostatni dymek (sonner). Dymki układają się w stos — lokatory po samej nazwie przycisku bywają niejednoznaczne. */
export function lastToast(page: Page): Locator {
  return page.locator("[data-sonner-toast]").last();
}

/** Przycisk „Cofnij” w dymku zawierającym `text` (strict mode nie narzeka przy kilku dymkach naraz). */
export function undoIn(page: Page, text: string | RegExp): Locator {
  return page.getByRole("listitem").filter({ hasText: text }).getByRole("button", { name: "Cofnij" });
}

/** Dodaje notatkę z paska (wersja stołowa): tytuł i opcjonalnie treść, czeka na jej pojawienie się w siatce. */
export async function addNote(page: Page, title: string, content = ""): Promise<void> {
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  if (content) await page.getByPlaceholder("Treść notatki...").fill(content);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

/**
 * Seeduje notatki przez `localStorage` (migracja przy starcie) tylko raz na kartę —
 * odświeżenie strony nie nadpisuje już zmian zrobionych w teście.
 */
export async function seedNotes(page: Page, notes: unknown[]): Promise<void> {
  await page.addInitScript((n) => {
    if (sessionStorage.getItem("e2e-seeded")) return;
    sessionStorage.setItem("e2e-seeded", "1");
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy-notes-data", JSON.stringify(n));
  }, notes);
}

/**
 * Włącza okno potwierdzenia przed kosza i archiwum (plan 3.1: domyślnie bez pytania, jest „Cofnij”).
 * Testy, które sprawdzają przepływ z pytaniem, wywołują to na początku i przeładowują stronę.
 */
export async function askBeforeTrashAndArchive(page: Page): Promise<void> {
  await page.evaluate(() => localStorage.setItem("kaczy.confirmPrefs.v1", JSON.stringify({ trash: true, archive: true })));
  await page.reload();
}

/**
 * Podzakładka „Nauki” w Pracy (Quiz, Tablica, Lista): Quiz, Tablica i Lista leżą pod zakładką „Nauka”,
 * więc z Budowy, Dziennika albo Planów trzeba najpierw w nią wejść. Bezpieczne, gdy podzakładka jest już widoczna.
 */
export async function openLearn(page: Page, name: "Quiz" | "Tablica" | "Lista kontrolna" | "Lista"): Promise<void> {
  // Zakładka „Lista” ma nazwę dostępną „Lista kontrolna” (aria-label).
  const sub = name === "Lista" ? page.getByRole("tab", { name: /^Lista/ }) : page.getByRole("tab", { name, exact: true });
  if (!(await sub.isVisible())) await page.getByRole("tab", { name: "Nauka", exact: true }).click();
  await sub.click();
}

/**
 * Segment karty budowy (Dziś, Materiał, Punkty, Pieniądze, Papiery): panele leżą w segmentach, a nieaktywny
 * segment nie jest w drzewie strony. Bezpieczne, gdy segment jest już otwarty. `card` = `getByTestId("site-card")`.
 */
export async function openSection(card: Locator, name: "Dziś" | "Materiał" | "Punkty" | "Pieniądze" | "Papiery"): Promise<void> {
  const tab = card.getByRole("tab", { name, exact: true });
  if ((await tab.getAttribute("data-state")) !== "active") await tab.click();
}

type CardSectionName = "Dziś" | "Materiał" | "Punkty" | "Pieniądze" | "Papiery";
const PANEL_SECTION: Record<string, CardSectionName> = {
  "site-stages": "Dziś", "site-plan": "Dziś", "site-faults": "Dziś", "site-time": "Dziś",
  "site-shortages": "Materiał", "site-material": "Materiał", "site-order": "Materiał",
  "site-points": "Punkty", "site-measure": "Punkty", "site-billing": "Pieniądze", "site-extra-works": "Pieniądze", "site-decision-open": "Dziś",
  "site-docs": "Papiery", "site-service": "Papiery", "site-data": "Papiery", "site-recipients": "Papiery",
  "handover-open": "Papiery", "site-package-open": "Papiery",
};
const cardOf = (from: Page | Locator): Locator => ("goto" in from ? from.getByTestId("site-card") : from);

/** Panel karty budowy po `data-testid`: otwiera jego segment i zwraca lokator. `from` = strona albo lokator karty. */
export async function inCard(from: Page | Locator, id: string): Promise<Locator> {
  const card = cardOf(from);
  const section = PANEL_SECTION[id];
  if (section) await openSection(card, section);
  return card.getByTestId(id);
}

/** Segment „Papiery” (dane, odbiorcy, dokumenty, protokół, paczki, archiwum): zwraca kartę po otwarciu segmentu. */
export async function inPapiery(from: Page | Locator): Promise<Locator> {
  const card = cardOf(from);
  await openSection(card, "Papiery");
  return card;
}

/** Okno „Protokół odbioru” z karty (B4): zakres, podpis, PDF, tekst i druk. Bezpieczne, gdy okno jest już otwarte. */
export async function openHandover(from: Page | Locator): Promise<Locator> {
  const page = "goto" in from ? from : from.page();
  const dialog = page.getByTestId("handover-dialog");
  if (!(await dialog.isVisible())) await (await inPapiery(from)).getByTestId("handover-open").click();
  await dialog.waitFor();
  return dialog;
}

/**
 * A4.3: przed przeładowaniem dokument musi być już w IndexedDB. Do 2026-12-23 czekało na dymek „Zapisano”, ale ten gaśnie
 * po chwili i wolniejszy WebKit go nie zdążał zobaczyć — teraz czyta stan zapisu (`waitForSaved`).
 */
export async function whenSaved(page: Page): Promise<void> {
  await waitForSaved(page);
}

/** A4.3: element przestał się ruszać (wjazd okna, dopasowanie płótna) — prostokąt taki sam w dwóch kolejnych odczytach. */
export async function untilStill(loc: Locator): Promise<void> {
  let prev = "";
  await expect.poll(async () => {
    const box = JSON.stringify(await loc.boundingBox());
    const same = box === prev && box !== "null";
    prev = box;
    return same;
  }, { intervals: [60, 100, 150, 250] }).toBe(true);
}

/** A4.3: animacje wejścia skończone — wszystkie wskazane elementy mają pełną nieprzezroczystość (kafle wjeżdżające kaskadą). */
export async function untilOpaque(loc: Locator): Promise<void> {
  await expect.poll(() => loc.evaluateAll((els) => els.every((el) => getComputedStyle(el).opacity === "1"))).toBe(true);
}


/**
 * Kafel narzędzia Dziennika (W2.3): narzędzia są w arkuszu „Narzędzia” w nagłówku. Otwiera arkusz, gdy kafla
 * nie widać, i zwraca kafel (`jobs-open`, `van-open`, `mileage-open`, …) — do kliknięcia albo sprawdzenia licznika.
 */
export async function journalTool(page: Page, testId: string): Promise<Locator> {
  const sheet = page.getByTestId("journal-tools");
  const tile = sheet.getByTestId(testId);
  // Zamykany arkusz (animacja wyjścia) ma jeszcze widoczne kafle — liczy się tylko otwarty.
  const open = (await sheet.count()) > 0 && (await sheet.getAttribute("data-state")) === "open";
  if (!open) {
    await expect(sheet).toHaveCount(0);
    await page.getByTestId("journal-tools-open").click();
  }
  await expect(tile).toBeVisible();
  return tile;
}

/** Otwiera narzędzie Dziennika przez arkusz „Narzędzia” (W2.3). */
export async function openJournalTool(page: Page, testId: string): Promise<void> {
  await (await journalTool(page, testId)).click();
}

/**
 * Czeka, aż aplikacja nie ma niezapisanych zmian: `data-save-state="clean"` na `<html>` (ustawia `saveStatus.ts`,
 * ten sam stan co `hasUnsavedWork`). Q-1 (2026-12-10): `page.goto` tuż po zapisie przeładowywał stronę, zanim
 * IndexedDB skończyło — pod obciążeniem wpis znikał albo nawigacja kończyła się `net::ERR_ABORTED` (ostrzeżenie
 * `beforeunload`). Najpierw jedna klatka, żeby zapis wywołany przez efekt albo zamknięcie okna zdążył się zacząć.
 */
export async function waitForSaved(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0))));
  // Brak atrybutu = aplikacja jeszcze niczego nie zgłosiła (żadnego zapisu od startu) — też czysto.
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.saveState ?? "clean"), {
    message: "stan zapisu (pending = zapis do IndexedDB w toku, draft = otwarty szkic, error = zapis się nie udał)",
  }).toBe("clean");
}

/**
 * `page.goto` dopiero po zakończonym zapisie (zob. `waitForSaved`) i po zdjęciu wpisu zamkniętego okna z historii.
 * Zamknięcie arkusza woła `history.back()` (`overlayHistory.ts`); pod obciążeniem cofnięcie przychodzi już po
 * starcie `goto` i przerywa go (`net::ERR_ABORTED`, Q-1 2026-12-10).
 */
export async function gotoWhenSaved(page: Page, url: string): Promise<void> {
  await settled(page);
  await page.goto(url);
}

/** `page.reload` z tych samych powodów co `gotoWhenSaved`. Tylko przy zamkniętych oknach: otwarte ma swój wpis w historii. */
export async function reloadWhenSaved(page: Page): Promise<void> {
  await settled(page);
  await page.reload();
}

async function settled(page: Page): Promise<void> {
  await waitForSaved(page);
  await expect.poll(() => page.evaluate(() => (history.state as Record<string, unknown> | null)?.__overlay ?? null), {
    message: "wpis okna w historii (cofnięcie po zamknięciu arkusza w toku)",
  }).toBeNull();
}

/**
 * Pula pytań do quizu (od 2026-12-11 aplikacja nie ma wbudowanych pytań z PDF): import `.md` przez „Moje pytania”,
 * tą samą drogą co użytkownik. Bez `md` — dawna pula 29 pytań z `e2e/fixtures/quiz-questions.md`. Wymaga strony `/praca`
 * na zakładce Quiz; kończy z zamkniętym oknem i zapisanym dokumentem.
 */
export async function importQuizQuestions(page: Page, { md, topic }: { md?: string; topic?: string } = {}): Promise<void> {
  const text = md ?? readFileSync(new URL("./fixtures/quiz-questions.md", import.meta.url), "utf8");
  const open = page.getByTestId("open-custom-questions");
  if (!(await open.isVisible())) await openLearn(page, "Quiz");
  await open.click();
  const dialog = page.getByTestId("custom-questions");
  await expect(dialog).toBeVisible();
  if (topic) await dialog.getByLabel("Temat pytania").selectOption(topic);
  await dialog.locator('input[type="file"]').setInputFiles({ name: "pytania.md", mimeType: "text/markdown", buffer: Buffer.from(text, "utf8") });
  await expect(page.getByText(/^Dodano \d+ pyta/)).toBeVisible();
  // Przycisk, nie Escape — Escape trafia też do skrótów strony (zwija panel boczny).
  await dialog.getByRole("button", { name: "Zamknij", exact: true }).last().click();
  await expect(dialog).toBeHidden();
  await waitForSaved(page);
  // Zamknięcie okna cofa wpis w historii z opóźnieniem — bez czekania cofnięcie przyszłoby po następnym przejściu.
  await expect.poll(() => page.evaluate(() => (history.state as Record<string, unknown> | null)?.__overlay ?? null)).toBeNull();
}

/**
 * Pasek akcji karty budowy jest przyklejony do dołu, więc zawsze zasłania część wiersza, który akurat jest pod nim. axe
 * bierze to za cel mniejszy niż 24 px, choć wystarczy przewinąć (WCAG 2.5.8 mówi o rozmiarze, nie o przewinięciu).
 * Na czas badania pasek stoi na końcu karty — dalej jest sprawdzany.
 */
export async function unstickThumbBar(page: Page): Promise<void> {
  await page.addStyleTag({ content: '[data-testid="site-thumb-bar"] { position: static !important; }' });
}

/** Pytanie o dane firmy przy pierwszym dokumencie już było — PDF powstaje od razu. Samo okno sprawdza `company.spec.ts`. */
export async function skipCompanyQuestion(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("kaczy.study.seller.v1")) localStorage.setItem("kaczy.study.seller.v1", JSON.stringify({ name: "", nip: "", address1: "", address2: "", asked: true }));
  });
}

/** Opisy elementów, których prawa krawędź jest za oknem (z tolerancją 1 px na zaokrąglenia). */
export function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scrollable = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === "auto" || o === "scroll") return true;
      }
      return false;
    };
    const out: string[] = [];
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right <= width + 1) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "contents" || cs.position === "fixed" && r.left >= width) continue;
      if (scrollable(el)) continue;
      const id = el.getAttribute("data-testid") ?? el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().slice(0, 30);
      out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} „${id}” right=${Math.round(r.right)}`);
    }
    return out;
  });
}

/** Na telefonie nic nie przewija się w bok i nie wystaje za prawą krawędź okna. */
export async function expectNoSideways(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "przewijanie w bok strony").toBeLessThanOrEqual(0);
  await expect.poll(() => overflowing(page), { message: "elementy za prawą krawędzią" }).toEqual([]);
}

/** Otwarte okno albo arkusz nie przewija się w bok. */
export async function expectNoSidewaysIn(box: Locator): Promise<void> {
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), "przewijanie w bok okna").toBeLessThanOrEqual(0);
}

/**
 * Pole godziny nie ucina wartości: jest co najmniej tak szerokie, jak ta sama kontrolka o naturalnej szerokości.
 * `scrollWidth` tu nie pomaga — części pola `time` leżą w ukrytym drzewie przeglądarki i ucinają się po cichu.
 */
export async function expectWholeValue(field: Locator): Promise<void> {
  const short = await field.evaluate((el: HTMLInputElement) => {
    const copy = el.cloneNode() as HTMLInputElement;
    copy.value = el.value;
    Object.assign(copy.style, { position: "absolute", visibility: "hidden", width: "max-content", minWidth: "0", flex: "none" });
    el.after(copy);
    const missing = copy.offsetWidth - el.offsetWidth;
    copy.remove();
    return missing;
  });
  expect(short, "brakujące piksele w polu godziny").toBeLessThanOrEqual(0);
}
